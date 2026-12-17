package com.pickleball.elo;

import com.pickleball.audit.service.AuditService;
import com.pickleball.common.exception.BusinessException;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

class MatchmakingServiceTest {
    private JdbcTemplate jdbc;
    private MatchmakingService service;
    private EloController controller;
    private AtomicLong clock;

    @BeforeEach
    void setup() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:doubles-"+UUID.randomUUID()+";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        jdbc = new JdbcTemplate(source);
        jdbc.execute("create table users(id bigint primary key)");
        jdbc.execute("create table elo_players(id bigint primary key,full_name varchar(120),phone varchar(16),experience varchar(24),pickleball_months int,other_sport varchar(120),rating int,games_played int,created_at timestamp,deleted_at timestamp)");
        jdbc.execute("create table elo_matches(id bigint auto_increment primary key,player_a_id bigint not null,player_b_id bigint not null,status varchar(20),score_a int,score_b int,created_at timestamp,confirmed_at timestamp)");
        for (int i=1;i<=8;i++) {
            jdbc.update("insert into users(id) values(?)",i);
            jdbc.update("insert into elo_players(id,full_name,experience,rating,games_played,created_at) values(?,?,'NEW',800,0,current_timestamp)",i,"Player "+i);
        }
        // Exercise the production migration, including backfilling old singles.
        jdbc.update("insert into elo_matches(player_a_id,player_b_id,status,score_a,score_b,created_at) values(7,8,'COMPLETED',11,9,current_timestamp)");
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V36__doubles_matchmaking.sql")).execute(source);
        clock = new AtomicLong(System.currentTimeMillis());
        service = new MatchmakingService(jdbc,new DataSourceTransactionManager(source),clock::get);
        controller = new EloController(jdbc,mock(LiveFaceVerifier.class),mock(AuditService.class),service);
    }

    private List<MatchmakingService.State> four() {
        var tickets = new ArrayList<MatchmakingService.State>();
        for (long i=1;i<=4;i++) tickets.add(service.join(i,i,"DOUBLES"));
        return tickets.stream().map(t -> service.poll(t.ticketId(),t.playerId())).toList();
    }
    private MatchmakingService.State accept(MatchmakingService.State ticket) {
        return service.accept(ticket.ticketId(),ticket.playerId(),ticket.groupId());
    }

    @Test void balancesTeamsAndRequiresAllFourBeforeCreatingOneMatch() {
        int[] ratings={1000,1020,1060,1080};
        for(int i=0;i<4;i++) jdbc.update("update elo_players set rating=? where id=?",ratings[i],i+1);
        var tickets=four();
        var proposal=tickets.getFirst();
        assertEquals("PROPOSED",proposal.status());
        assertEquals(4,proposal.members().size());
        assertEquals(2080,proposal.members().stream().filter(m -> m.team().equals("A")).mapToInt(MatchmakingService.Member::rating).sum());
        assertEquals(2080,proposal.members().stream().filter(m -> m.team().equals("B")).mapToInt(MatchmakingService.Member::rating).sum());
        for(int i=0;i<3;i++) assertNull(accept(tickets.get(i)).matchId());
        var ready=accept(tickets.get(3));
        assertNotNull(ready.matchId());
        assertEquals(4,jdbc.queryForObject("select count(*) from elo_match_players where match_id=?",Integer.class,ready.matchId()));
        assertEquals(ready.matchId(),accept(tickets.get(3)).matchId());
        assertEquals(2,jdbc.queryForObject("select count(*) from elo_matches",Integer.class));
        for(var ticket:tickets) assertEquals(ready.matchId(),service.poll(ticket.ticketId(),ticket.playerId()).matchId());
    }

    @Test void neverMixesModesOrExpandsBeforeThirtySeconds() {
        service.join(1,1,"SINGLES");
        service.join(2,2,"DOUBLES"); service.join(3,3,"DOUBLES");
        jdbc.update("update elo_players set rating=901 where id=4");
        service.join(4,4,"DOUBLES");
        var last=service.join(5,5,"DOUBLES");
        assertEquals("WAITING",last.status());
        assertEquals(0,jdbc.queryForObject("select count(*) from elo_queue where status='PROPOSED'",Integer.class));
        assertThrows(BusinessException.class,()->service.join(1,1,"DOUBLES"));
    }

    @Test void expansionThresholdsAreExact() {
        assertEquals(100,MatchmakingService.searchRange(0));
        assertEquals(100,MatchmakingService.searchRange(29_999));
        assertEquals(200,MatchmakingService.searchRange(30_000));
        assertEquals(200,MatchmakingService.searchRange(59_999));
        assertEquals(300,MatchmakingService.searchRange(60_000));
        assertEquals(300,MatchmakingService.searchRange(119_999));
        assertEquals(Integer.MAX_VALUE,MatchmakingService.searchRange(120_000));
    }

    @Test void singlesExpandsAtEachBoundaryIncludingTheReported102PointGap() {
        for (long[] example : List.of(new long[]{102,30_000},new long[]{200,30_000},new long[]{201,60_000},new long[]{300,60_000},new long[]{301,120_000},new long[]{2000,120_000})) {
            setup();
            jdbc.update("update elo_players set rating=924 where id=1");
            jdbc.update("update elo_players set rating=? where id=2",924+example[0]);
            var first=service.join(1,1,"SINGLES");
            assertEquals("WAITING",service.join(2,2,"SINGLES").status());
            clock.addAndGet(example[1]-1);
            assertEquals("WAITING",service.poll(first.ticketId(),1).status());
            clock.incrementAndGet();
            var proposed=service.poll(first.ticketId(),1);
            assertEquals("PROPOSED",proposed.status());
            assertNull(proposed.matchId());
            assertEquals(example[1]/1000,proposed.waitedSeconds());
            assertEquals(example[1]==120_000?null:example[1]==60_000?300:200,proposed.searchRange());
        }
    }

    @Test void cannotForceANewArrivalIntoAnOlderPlayersExpandedRange() {
        jdbc.update("update elo_players set rating=1400 where id=2");
        var first=service.join(1,1,"SINGLES");
        clock.addAndGet(120_000);
        var second=service.join(2,2,"SINGLES");
        assertEquals("WAITING",second.status());
        assertNull(service.poll(first.ticketId(),1).searchRange());
        assertEquals(100,second.searchRange());
        clock.addAndGet(119_999);
        assertEquals("WAITING",service.poll(second.ticketId(),2).status());
        clock.incrementAndGet();
        assertEquals("PROPOSED",service.poll(second.ticketId(),2).status());
    }

    @Test void choosesNearestOpponentForOldestEligiblePlayerAfterExpansion() {
        int[] ratings={1000,1600,1200};
        for(int i=0;i<ratings.length;i++) {
            jdbc.update("update elo_players set rating=? where id=?",ratings[i],i+1);
            service.join(i+1,i+1,"SINGLES");
            clock.incrementAndGet();
        }
        clock.addAndGet(120_000);
        String first=jdbc.queryForObject("select id from elo_queue where player_id=1",String.class);
        var proposal=service.poll(first,1);
        assertEquals(Set.of(1L,3L),new HashSet<>(proposal.members().stream().map(MatchmakingService.Member::playerId).toList()));
        assertEquals("WAITING",jdbc.queryForObject("select status from elo_queue where player_id=2",String.class));
    }

    @Test void doublesExpandsUsingDoublesRatingsAndStillRequiresFourAcceptances() {
        int[] ratings={800,1000,1200,1400};
        var tickets=new ArrayList<MatchmakingService.State>();
        for(int i=0;i<4;i++) {
            jdbc.update("update elo_players set doubles_rating=? where id=?",ratings[i],i+1);
            tickets.add(service.join(i+1,i+1,"DOUBLES"));
        }
        clock.addAndGet(119_999);
        assertEquals("WAITING",service.poll(tickets.getFirst().ticketId(),1).status());
        clock.incrementAndGet();
        var proposal=service.poll(tickets.getFirst().ticketId(),1);
        assertEquals("PROPOSED",proposal.status());
        assertEquals(2200,proposal.members().stream().filter(m->m.team().equals("A")).mapToInt(MatchmakingService.Member::rating).sum());
        assertEquals(2200,proposal.members().stream().filter(m->m.team().equals("B")).mapToInt(MatchmakingService.Member::rating).sum());
        for(int i=0;i<3;i++) assertNull(accept(service.poll(tickets.get(i).ticketId(),i+1)).matchId());
        assertNotNull(accept(service.poll(tickets.get(3).ticketId(),4)).matchId());
    }

    @Test void equalRatingDistancePrefersTheEarlierOpponentAcrossWindows() {
        for(int i=1;i<=3;i++) {
            jdbc.update("update elo_players set rating=? where id=?",1000+(i-1)*400,i);
            service.join(i,i,"SINGLES");
            clock.incrementAndGet();
        }
        jdbc.update("update elo_players set rating=1100 where id=2");
        jdbc.update("update elo_players set rating=900 where id=3");
        String ticket=jdbc.queryForObject("select id from elo_queue where player_id=1",String.class);
        assertEquals(Set.of(1L,2L),new HashSet<>(service.poll(ticket,1).members().stream().map(MatchmakingService.Member::playerId).toList()));
    }

    @Test void expandedProposalsStillExpireAndKeepAcceptedPlayersWaitingTime() {
        jdbc.update("update elo_players set rating=1001 where id=2");
        var first=service.join(1,1,"SINGLES");
        var second=service.join(2,2,"SINGLES");
        clock.addAndGet(60_000);
        var proposal=service.poll(first.ticketId(),1);
        accept(proposal);
        clock.addAndGet(30_000);
        var returned=service.poll(first.ticketId(),1);
        assertEquals("WAITING",returned.status());
        assertEquals(90,returned.waitedSeconds());
        assertEquals(300,returned.searchRange());
        assertEquals("EXPIRED",service.poll(second.ticketId(),2).status());
        assertEquals(0,jdbc.queryForObject("select count(*) from elo_matches where status='READY'",Integer.class));
    }

    @Test void timeoutKeepsAcceptedPlayersAndRejectsLateOrStaleConfirmations() {
        var tickets=four();
        accept(tickets.getFirst());
        long originalTime=jdbc.queryForObject("select created_ms from elo_queue where id=?",Long.class,tickets.getFirst().ticketId());
        jdbc.update("update elo_queue set deadline_ms=0");
        assertEquals("EXPIRED",accept(tickets.get(1)).status());
        assertEquals("WAITING",service.poll(tickets.getFirst().ticketId(),1).status());
        assertEquals(originalTime,jdbc.queryForObject("select created_ms from elo_queue where id=?",Long.class,tickets.getFirst().ticketId()));
        service.join(5,5,"DOUBLES");service.join(6,6,"DOUBLES");service.join(7,7,"DOUBLES");
        assertThrows(BusinessException.class,()->accept(tickets.getFirst()));
        assertEquals(1,jdbc.queryForObject("select count(*) from elo_matches",Integer.class));
    }

    @Test void cancellationReleasesOthersAndOwnershipIsEnforced() {
        var tickets=four();
        assertThrows(BusinessException.class,()->service.poll(tickets.getFirst().ticketId(),2));
        assertThrows(BusinessException.class,()->service.accept(tickets.getFirst().ticketId(),2,tickets.getFirst().groupId()));
        assertThrows(BusinessException.class,()->service.cancel(tickets.getFirst().ticketId(),2));
        service.cancel(tickets.getFirst().ticketId(),1);
        for(int i=1;i<4;i++) assertEquals("WAITING",service.poll(tickets.get(i).ticketId(),i+1).status());
        assertEquals("PROPOSED",service.join(5,5,"DOUBLES").status());
    }

    @Test void stateSurvivesRestartAndConcurrentAcceptanceCreatesExactlyOneMatch() throws Exception {
        var tickets=four();
        var restarted=new MatchmakingService(jdbc,new DataSourceTransactionManager(Objects.requireNonNull(jdbc.getDataSource())));
        assertEquals(tickets.getFirst().groupId(),restarted.poll(tickets.getFirst().ticketId(),1).groupId());
        try(var executor=Executors.newFixedThreadPool(4)) {
            var tasks=tickets.stream().<Callable<MatchmakingService.State>>map(t -> () -> restarted.accept(t.ticketId(),t.playerId(),t.groupId())).toList();
            for(var result:executor.invokeAll(tasks)) result.get(10,TimeUnit.SECONDS);
        }
        assertEquals(1,jdbc.queryForObject("select count(*) from elo_matches where mode='DOUBLES'",Integer.class));
    }

    @Test void doublesScoreUpdatesFourPlayersOnceWithoutChangingSinglesRating() {
        var tickets=four(); for(var ticket:tickets) accept(ticket);
        var ready=service.poll(tickets.getFirst().ticketId(),1);
        assertThrows(BusinessException.class,()->service.join(1,1,"SINGLES"));
        controller.score(ready.matchId(),new EloController.Score(11,9));
        for(var member:ready.members()) {
            assertEquals(member.team().equals("A")?816:784,jdbc.queryForObject("select doubles_rating from elo_players where id=?",Integer.class,member.playerId()));
            assertEquals(800,jdbc.queryForObject("select rating from elo_players where id=?",Integer.class,member.playerId()));
            assertEquals(1,jdbc.queryForObject("select doubles_games_played from elo_players where id=?",Integer.class,member.playerId()));
            assertNotNull(controller.players().stream().filter(p -> p.id()==member.playerId()).findFirst().orElseThrow().lastPlayedAt());
        }
        assertThrows(BusinessException.class,()->controller.score(ready.matchId(),new EloController.Score(11,9)));
        assertEquals("COMPLETED",service.poll(tickets.getFirst().ticketId(),1).status());
        assertEquals("WAITING",service.join(1,1,"SINGLES").status());
    }

    @Test void erasingAnyDoublesMemberCancelsMatchAndFreesAllFour() {
        var tickets=four(); for(var ticket:tickets) accept(ticket);
        var ready=service.poll(tickets.getFirst().ticketId(),1);
        long erased=ready.members().getLast().playerId();
        service.locked(()-> {service.erase(erased);return null;});
        assertEquals("CANCELLED",jdbc.queryForObject("select status from elo_matches where id=?",String.class,ready.matchId()));
        assertEquals(0,jdbc.queryForObject("select count(*) from elo_queue where active_player_id is not null",Integer.class));
    }

    @Test void migrationPreservesSinglesAndWaitingTicketsExpire() {
        assertEquals(2,jdbc.queryForObject("select count(*) from elo_match_players where match_id=1",Integer.class));
        var ticket=service.join(1,1,"SINGLES");
        jdbc.update("update elo_queue set created_ms=0 where id=?",ticket.ticketId());
        assertEquals("EXPIRED",service.poll(ticket.ticketId(),1).status());
    }

    @Test void invalidScoresRollbackAndConcurrentScoringAppliesEloOnlyOnce() throws Exception {
        var tickets=four(); for(var ticket:tickets) accept(ticket);
        long match=service.poll(tickets.getFirst().ticketId(),1).matchId();
        assertThrows(IllegalArgumentException.class,()->controller.score(match,new EloController.Score(11,11)));
        assertThrows(IllegalArgumentException.class,()->controller.score(match,new EloController.Score(-1,11)));
        assertEquals("READY",controller.matches().getFirst().status());
        try(var executor=Executors.newFixedThreadPool(2)) {
            Callable<Boolean> score=()-> {
                try { controller.score(match,new EloController.Score(11,9)); return true; }
                catch(BusinessException alreadyScored) { return false; }
            };
            int successes=0;
            for(var result:executor.invokeAll(List.of(score,score))) if(result.get(10,TimeUnit.SECONDS)) successes++;
            assertEquals(1,successes);
        }
        assertEquals(4,jdbc.queryForObject("select sum(doubles_games_played) from elo_players",Integer.class));
        var singles=controller.createMatch(new EloController.Pair(1,2));
        var before=jdbc.queryForList("select doubles_rating,doubles_games_played from elo_players order by id");
        controller.score(singles.id(),new EloController.Score(11,9));
        assertEquals(before,jdbc.queryForList("select doubles_rating,doubles_games_played from elo_players order by id"));
        assertEquals(816,jdbc.queryForObject("select rating from elo_players where id=1",Integer.class));
    }

    @Test void queueHttpResponseContainsTeamsAndRejectsAnotherOwner() throws Exception {
        var tickets=four();
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new com.pickleball.common.exception.GlobalExceptionHandler()).build();
        // Controller authentication resolves real account ownership; use names only in this HTTP test.
        jdbc.execute("alter table users add username varchar(80)");
        jdbc.execute("alter table users add role varchar(20) default 'PLAYER'");
        jdbc.execute("alter table users add enabled boolean default true");
        jdbc.update("update users set username='owner' where id=1");
        jdbc.update("update users set username='other' where id=2");
        var owner=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("owner","",List.of());
        var other=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("other","",List.of());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/elo/queue/"+tickets.getFirst().ticketId()).principal(owner))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.mode").value("DOUBLES"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.searchRange").value(100))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.waitedSeconds").value(0))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.members.length()").value(4));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/elo/queue/"+tickets.getFirst().ticketId()+"/accept")
                        .principal(other).contentType("application/json").content("{\"groupId\":\""+tickets.getFirst().groupId()+"\"}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isForbidden());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/elo/queue/"+tickets.getFirst().ticketId()+"/accept")
                        .principal(owner).contentType("application/json").content("{\"groupId\":\""+tickets.getFirst().groupId()+"\"}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.accepted").value(true));
    }
}
