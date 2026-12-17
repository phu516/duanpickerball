package com.pickleball.notification;

import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.mock.web.MockHttpServletResponse;
import com.pickleball.common.exception.BusinessException;
import static org.junit.jupiter.api.Assertions.*;

class AdminNotificationControllerTest {
    JdbcTemplate jdbc;
    AdminNotificationController controller;
    final UsernamePasswordAuthenticationToken admin=new UsernamePasswordAuthenticationToken("admin","",List.of());
    @BeforeEach void setup() {
        var ds=new DriverManagerDataSource("jdbc:h2:mem:notifications-"+UUID.randomUUID()+";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");
        jdbc=new JdbcTemplate(ds);
        jdbc.execute("create table users(id bigint primary key,username varchar(80),role varchar(20),enabled boolean)");
        jdbc.execute("create table bookings(id bigint primary key,booking_code varchar(40),guest_name varchar(120),status varchar(30))");
        jdbc.execute("create table orders(id bigint primary key,order_code varchar(40),guest_name varchar(120),status varchar(30),total_amount decimal(18,2))");
        jdbc.execute("create table payments(id bigint primary key,booking_id bigint,order_id bigint,purpose varchar(30),status varchar(30),amount decimal(18,2))");
        jdbc.execute("create table booking_items(id bigint primary key,booking_id bigint,quantity int,product_name varchar(120),item_kind varchar(20),status varchar(20))");
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V40__admin_notification_reads.sql")).execute(ds);
        jdbc.update("insert into users values(1,'admin','ADMIN',true),(2,'other','ADMIN',true),(3,'customer','PLAYER',true)");
        jdbc.update("insert into bookings values(1,'PS1','Khách A','CONFIRMED'),(2,'PS2','Khách B','HOLD'),(3,'PS3','Khách C','CANCELLED')");
        jdbc.update("insert into orders values(1,'DH1','Khách A','NEW',100),(2,'DH2','Khách B','NEW',100),(3,'DH3','Khách C','COMPLETED',100)");
        jdbc.update("insert into payments values(1,1,null,'DEPOSIT','SUCCEEDED',30),(2,2,null,'DEPOSIT','PENDING',30),(3,null,1,'ORDER','SUCCEEDED',100),(4,null,2,'ORDER','PENDING',100),(5,null,3,'ORDER','SUCCEEDED',100)");
        jdbc.update("insert into booking_items values(1,1,1,'Vợt A','LOAN','HELD'),(2,1,1,'Bóng','LOAN','HELD'),(3,3,1,'Vợt','LOAN','HELD'),(4,1,1,'Nước','PURCHASE','HELD')");
        controller=new AdminNotificationController(jdbc);
    }
    AdminNotificationController.Snapshot snapshot(){return controller.list(admin,new MockHttpServletResponse());}
    @Test void includesOnlyPaidNewOrdersDepositedBookingsAndActiveLoans() {
        var items=snapshot().items();
        assertEquals(4,items.size());
        assertEquals(1,items.stream().filter(n->n.kind().equals("bookings")).count());
        assertEquals(1,items.stream().filter(n->n.kind().equals("orders")).count());
        assertEquals(2,items.stream().filter(n->n.kind().equals("loans")).count());
    }
    @Test void markingReadPersistsPerAdminAndDoesNotChangeBusinessStatus() {
        var read=new AdminNotificationController.ReadRequest(snapshot().items().stream().map(n->new AdminNotificationController.Seen(n.kind(),n.id(),n.version())).toList());
        controller.read(admin,read);controller.read(admin,read);
        assertTrue(snapshot().items().isEmpty());
        assertEquals(4,controller.list(new UsernamePasswordAuthenticationToken("other","",List.of()),new MockHttpServletResponse()).items().size());
        assertEquals("CONFIRMED",jdbc.queryForObject("select status from bookings where id=1",String.class));
        assertEquals("NEW",jdbc.queryForObject("select status from orders where id=1",String.class));
        assertEquals("HELD",jdbc.queryForObject("select status from booking_items where id=1",String.class));
    }
    @Test void concurrentNewQuantityAndNewReceiptsAreNotAccidentallyMarkedRead() {
        jdbc.update("update booking_items set quantity=2 where id=1");
        controller.read(admin,new AdminNotificationController.ReadRequest(List.of(new AdminNotificationController.Seen("loans",1,1))));
        assertEquals(2,snapshot().items().stream().filter(n->n.kind().equals("loans")&&n.id()==1).findFirst().orElseThrow().version());
        controller.read(admin,new AdminNotificationController.ReadRequest(List.of(new AdminNotificationController.Seen("loans",1,9999))));
        jdbc.update("update booking_items set quantity=3 where id=1");
        assertTrue(snapshot().items().stream().anyMatch(n->n.kind().equals("loans")&&n.id()==1));
        jdbc.update("update bookings set status='CHECKED_IN' where id=1");
        assertFalse(snapshot().items().stream().anyMatch(n->n.kind().equals("bookings")));
    }
    @Test void customersAndAnonymousUsersCannotReadOrAcknowledgeAdminNotices() {
        assertThrows(BusinessException.class,()->controller.list(null,new MockHttpServletResponse()));
        var customer=new UsernamePasswordAuthenticationToken("customer","",List.of());
        assertThrows(BusinessException.class,()->controller.list(customer,new MockHttpServletResponse()));
        assertThrows(BusinessException.class,()->controller.read(customer,new AdminNotificationController.ReadRequest(List.of())));
    }
    @Test void httpApiReturnsUnreadItemsAndValidatesAcknowledgements() throws Exception {
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new com.pickleball.common.exception.GlobalExceptionHandler()).build();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/admin/notifications").principal(admin))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control","no-store"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.items.length()").value(4));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/admin/notifications/read")
                        .principal(admin).contentType("application/json").content("{\"items\":[{\"kind\":null,\"id\":1,\"version\":1}]}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isBadRequest());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/admin/notifications/read")
                        .principal(admin).contentType("application/json").content("{\"items\":[{\"kind\":\"orders\",\"id\":1,\"version\":1}]}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isNoContent());
        assertFalse(snapshot().items().stream().anyMatch(n->n.kind().equals("orders")));
    }
}
