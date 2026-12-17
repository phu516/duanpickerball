package com.pickleball.elo;

import com.pickleball.common.exception.BusinessException;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import static org.junit.jupiter.api.Assertions.*;

class MatchRoomServiceTest {
    private JdbcTemplate jdbc;
    private MatchmakingService matchmaking;
    private MatchRoomService rooms;
    private MatchChatUpdates updates;

    @BeforeEach void setup() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:chat-"+UUID.randomUUID()+";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        jdbc = new JdbcTemplate(source);
        jdbc.execute("create table users(id bigint primary key,username varchar(80),role varchar(20),enabled boolean,elo_player_id bigint unique,phone varchar(20))");
        jdbc.execute("create table elo_players(id bigint primary key,full_name varchar(120),phone varchar(20),rating int,games_played int,deleted_at timestamp)");
        jdbc.execute("create table elo_matches(id bigint auto_increment primary key,player_a_id bigint,player_b_id bigint,status varchar(20),score_a int,score_b int,created_at timestamp,confirmed_at timestamp)");
        for (int i=1;i<=6;i++) {
            jdbc.update("insert into users values(?,?,'PLAYER',true,?,?)",i,"user"+i,i,"090000000"+i);
            jdbc.update("insert into elo_players values(?,?,?,800,0,null)",i,"Khách "+i,"080000000"+i);
        }
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V36__doubles_matchmaking.sql"),
                new ClassPathResource("db/migration/V39__elo_match_chat.sql")).execute(source);
        matchmaking = new MatchmakingService(jdbc,new DataSourceTransactionManager(source));
        updates = new MatchChatUpdates(jdbc);
        rooms = new MatchRoomService(jdbc,new DataSourceTransactionManager(source),updates);
    }

    private long match(int count) {
        var tickets = new ArrayList<MatchmakingService.State>();
        for(long i=1;i<=count;i++) tickets.add(matchmaking.join(i,i,count==4?"DOUBLES":"SINGLES"));
        Long matchId = null;
        for(var ticket:tickets) {
            var proposed=matchmaking.poll(ticket.ticketId(),ticket.playerId());
            matchId=matchmaking.accept(proposed.ticketId(),proposed.playerId(),proposed.groupId()).matchId();
        }
        return matchId;
    }
    private MatchRoomService.SendMessage message(String text) { return new MatchRoomService.SendMessage(UUID.randomUUID().toString(),text); }

    @Test void singlesMembersCanReadContactAndMessagesButOutsidersCannot() {
        long id=match(2);
        var room=rooms.room(id,"user1",0,null);
        assertEquals(2,room.members().size());
        assertEquals("0900000002",room.members().get(1).phone());
        assertFalse(room.readOnly());
        var sent=rooms.send(id,"user1",message("Xin chào, hẹn sân lúc 18h!"));
        assertEquals(sent,rooms.room(id,"user2",0,null).messages().getFirst());
        assertThrows(BusinessException.class,()->rooms.room(id,"user3",0,null));
        assertThrows(BusinessException.class,()->rooms.send(id,"user3",message("outsider")));
        assertThrows(BusinessException.class,()->rooms.room(id,null,0,null));
        jdbc.update("update users set enabled=false where id=1");
        assertThrows(BusinessException.class,()->rooms.room(id,"user1",0,null));
    }

    @Test void doublesSharesOneRoomAmongExactlyFourPlayersAndSupportsQueueAccount() {
        long id=match(4);
        jdbc.update("update users set elo_player_id=null where id=1");
        for(int i=1;i<=4;i++) {
            assertEquals(4,rooms.room(id,"user"+i,0,null).members().size());
            rooms.send(id,"user"+i,message("Chào từ "+i));
        }
        assertEquals(4,rooms.room(id,"user1",0,null).messages().size());
        assertThrows(BusinessException.class,()->rooms.room(id,"user5",0,null));
        jdbc.update("update users set phone='' where id=2");
        assertEquals("0800000002",rooms.room(id,"user1",0,null).members().get(1).phone());
        jdbc.update("update elo_players set deleted_at=current_timestamp where id=2");
        assertNull(rooms.room(id,"user1",0,null).members().get(1).phone());
    }

    @Test void membershipCanComeFromLinkedProfileOrOriginalQueueButNeverAnotherMatch() {
        long id=match(2);
        // The original queue owner can still enter after their optional profile link is absent.
        jdbc.update("update users set elo_player_id=null where id=1");
        assertEquals(1,rooms.room(id,"user1",0,null).playerId());
        assertEquals("Chào đối thủ",rooms.send(id,"user1",message("Chào đối thủ")).content());
        // A linked participant can enter even if old queue records have been removed.
        jdbc.update("delete from elo_queue where account_id=2");
        assertEquals(2,rooms.room(id,"user2",0,null).playerId());
        // Queueing in a different match does not grant access to this room.
        var third=matchmaking.join(3,3,"SINGLES");
        var fourth=matchmaking.join(4,4,"SINGLES");
        var proposed=matchmaking.poll(third.ticketId(),3);
        matchmaking.accept(third.ticketId(),3,proposed.groupId());
        var other=matchmaking.accept(fourth.ticketId(),4,proposed.groupId());
        jdbc.update("update users set elo_player_id=null where id=3");
        assertEquals(3,rooms.room(other.matchId(),"user3",0,null).playerId());
        assertThrows(BusinessException.class,()->rooms.room(id,"user3",0,null));
        assertThrows(BusinessException.class,()->rooms.send(id,"user3",message("Không thuộc trận")));
        jdbc.update("update users set role='ADMIN' where id=1");
        assertThrows(BusinessException.class,()->rooms.room(id,"user1",0,null));
    }

    @Test void roomHttpEndpointOpensSendsAndPollsMessagesForAnAuthorizedMember() throws Exception {
        long id=match(2);
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new MatchRoomController(rooms))
                .setControllerAdvice(new com.pickleball.common.exception.GlobalExceptionHandler()).build();
        var owner=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("user1","",List.of());
        var outsider=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("user3","",List.of());
        String path="/api/v1/elo/matches/"+id;
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path+"/room").principal(owner))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control","no-store"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.members.length()").value(2))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.messages.length()").value(0));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path+"/messages").principal(owner)
                        .contentType("application/json").content("{\"clientMessageId\":\""+UUID.randomUUID()+"\",\"content\":\"Hẹn bạn lúc 18h\"}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.content").value("Hẹn bạn lúc 18h"));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path+"/room?afterId=0").principal(owner))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.messages.length()").value(1));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path+"/room").principal(outsider))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isForbidden());
    }

    @Test void liveEventsRequireMembershipAndAnnounceOnlyCommittedNewMessages() throws Exception {
        long id=match(2);
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new MatchRoomController(rooms))
                .setControllerAdvice(new com.pickleball.common.exception.GlobalExceptionHandler()).build();
        var owner=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("user1","",List.of());
        var outsider=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("user3","",List.of());
        String path="/api/v1/elo/matches/"+id+"/events";
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path).principal(outsider))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isForbidden());
        var stream=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path).principal(owner))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.request().asyncStarted())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("X-Accel-Buffering","no"))
                .andReturn();
        assertTrue(stream.getResponse().getContentAsString().contains("event:ready"));
        var transaction=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource()));
        transaction.execute(status -> {
            rooms.send(id,"user1",message("Không được thông báo khi rollback"));
            assertFalse(new String(stream.getResponse().getContentAsByteArray(),java.nio.charset.StandardCharsets.UTF_8).contains("messages-changed"));
            status.setRollbackOnly(); return null;
        });
        assertFalse(stream.getResponse().getContentAsString().contains("messages-changed"));
        assertTrue(rooms.room(id,"user2",0,null).messages().isEmpty());
        var request=message("Tin đã lưu");
        rooms.send(id,"user1",request);
        String announced=stream.getResponse().getContentAsString();
        assertTrue(announced.contains("event:messages-changed"));
        assertFalse(announced.contains("Tin đã lưu"));
        rooms.send(id,"user1",request);
        assertEquals(announced,stream.getResponse().getContentAsString());
        stream.getRequest().getAsyncContext().complete();
    }

    @Test void databaseWatcherCatchesOtherBackendMessagesAndMatchCompletion() throws Exception {
        long id=match(2);
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new MatchRoomController(rooms)).build();
        var owner=new org.springframework.security.authentication.UsernamePasswordAuthenticationToken("user1","",List.of());
        var stream=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/v1/elo/matches/"+id+"/events").principal(owner)).andReturn();
        updates.checkForChanges();
        String baseline=stream.getResponse().getContentAsString();
        var otherBackend=new MatchRoomService(jdbc,new DataSourceTransactionManager(jdbc.getDataSource()),new MatchChatUpdates(jdbc));
        otherBackend.send(id,"user2",message("Tin từ máy chủ khác"));
        assertEquals(baseline,stream.getResponse().getContentAsString());
        updates.checkForChanges();
        String changed=stream.getResponse().getContentAsString();
        assertTrue(changed.length()>baseline.length());
        updates.checkForChanges();
        assertEquals(changed,stream.getResponse().getContentAsString());
        jdbc.update("update elo_matches set status='COMPLETED' where id=?",id);
        updates.checkForChanges();
        assertTrue(stream.getResponse().getContentAsString().length()>changed.length());
        assertTrue(rooms.room(id,"user1",0,null).readOnly());
        stream.getRequest().getAsyncContext().complete();
    }

    @Test void idleLiveChatDoesNotQueryTheDatabase() {
        var unused=org.mockito.Mockito.mock(JdbcTemplate.class);
        new MatchChatUpdates(unused).checkForChanges();
        org.mockito.Mockito.verifyNoInteractions(unused);
    }

    @Test void sendingChatDoesNotWaitForTheGlobalMatchmakingQueueLock() throws Exception {
        long id=match(2);
        var locked=new CountDownLatch(1);
        var release=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(2)) {
            var queue=executor.submit(()->matchmaking.locked(()->{
                locked.countDown();
                try { if(!release.await(5,TimeUnit.SECONDS)) throw new AssertionError("Timed out waiting to release test lock"); }
                catch(InterruptedException error) { Thread.currentThread().interrupt();throw new RuntimeException(error); }
                return true;
            }));
            try {
                assertTrue(locked.await(3,TimeUnit.SECONDS));
                var sending=executor.submit(()->rooms.send(id,"user1",message("Không đợi hàng chờ tìm trận")));
                assertEquals("Không đợi hàng chờ tìm trận",sending.get(2,TimeUnit.SECONDS).content());
            } finally { release.countDown(); }
            assertTrue(queue.get(3,TimeUnit.SECONDS));
        }
    }

    @Test void retryIsIdempotentAndClosedMatchesAreReadOnly() throws Exception {
        long id=match(2);
        var request=message("  Hẹn lúc 18h  ");
        try(var pool=Executors.newFixedThreadPool(2)) {
            var first=pool.submit(()->rooms.send(id,"user1",request));
            var second=pool.submit(()->rooms.send(id,"user1",request));
            assertEquals(first.get(10,TimeUnit.SECONDS).id(),second.get(10,TimeUnit.SECONDS).id());
        }
        assertEquals(1,rooms.room(id,"user2",0,null).messages().size());
        assertThrows(BusinessException.class,()->rooms.send(id,"user1",new MatchRoomService.SendMessage(request.clientMessageId(),"khác")));
        for(String status:List.of("COMPLETED","CANCELLED")) {
            jdbc.update("update elo_matches set status=? where id=?",status,id);
            assertTrue(rooms.room(id,"user2",0,null).readOnly());
            assertEquals("Hẹn lúc 18h",rooms.send(id,"user1",request).content());
            assertThrows(BusinessException.class,()->rooms.send(id,"user2",message("tin mới")));
        }
    }

    @Test void paginatesWithoutGapsAndValidatesContentAndCursors() {
        long id=match(2);
        for(int i=0;i<105;i++) rooms.send(id,"user1",message("Tin "+i));
        var recent=rooms.room(id,"user2",0,null);
        assertEquals(50,recent.messages().size()); assertTrue(recent.hasMore());
        assertEquals("Tin 55",recent.messages().getFirst().content());
        var older=rooms.room(id,"user2",0,recent.messages().getFirst().id());
        assertEquals("Tin 5",older.messages().getFirst().content()); assertTrue(older.hasMore());
        var oldest=rooms.room(id,"user2",0,older.messages().getFirst().id());
        assertEquals(5,oldest.messages().size()); assertFalse(oldest.hasMore());
        var updates=rooms.room(id,"user2",oldest.messages().getLast().id(),null);
        assertEquals("Tin 5",updates.messages().getFirst().content()); assertTrue(updates.hasMore());
        assertTrue(rooms.room(id,"user1",recent.messages().getLast().id(),null).messages().isEmpty());
        for(String invalid:List.of(" ","a".repeat(2001),"a\0")) assertThrows(BusinessException.class,()->rooms.send(id,"user1",message(invalid)));
        assertThrows(BusinessException.class,()->rooms.room(id,"user1",-1,null));
        assertThrows(BusinessException.class,()->rooms.room(id,"user1",1,1L));
        assertThrows(BusinessException.class,()->rooms.send(id,"user1",new MatchRoomService.SendMessage(null,"hello")));
    }
}
