package com.pickleball.notification;

import com.pickleball.common.exception.BusinessException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/notifications")
public class AdminNotificationController {
    private final JdbcTemplate jdbc;
    public AdminNotificationController(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    public record Notice(String kind,long id,long groupId,int version,String code,String detail) {}
    public record Snapshot(List<Notice> items) {}
    public record Seen(String kind,long id,int version) {}
    public record ReadRequest(List<Seen> items) {}

    @GetMapping
    @Transactional(readOnly=true)
    public Snapshot list(Authentication auth, jakarta.servlet.http.HttpServletResponse response) {
        response.setHeader("Cache-Control","no-store");
        return snapshot(actor(auth));
    }

    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void read(Authentication auth,@RequestBody ReadRequest request) {
        long actor=actor(auth);
        if(request==null || request.items()==null || request.items().size()>1000
                || request.items().stream().anyMatch(item->item==null || item.kind()==null || !Set.of("bookings","orders","loans").contains(item.kind()) || item.id()<1 || item.version()<1))
            throw new BusinessException(HttpStatus.BAD_REQUEST,"INVALID_NOTIFICATION","Thông báo không hợp lệ.");
        Map<String,Notice> current=new HashMap<>();
        for(var notice:snapshot(actor).items()) current.put(notice.kind()+":"+notice.id(),notice);
        var parameters=new ArrayList<Object>();
        var rows=new ArrayList<String>();
        for(var item:request.items()) {
            Notice notice=current.get(item.kind()+":"+item.id());
            if(notice==null) continue;
            rows.add("(?,?,?,?,?)");
            parameters.addAll(List.of(actor,item.kind(),item.id(),Math.min(item.version(),notice.version()),LocalDateTime.now(ZoneOffset.UTC)));
        }
        if(!rows.isEmpty()) jdbc.update("insert into admin_notification_reads(user_id,kind,resource_id,seen_version,seen_at) values "
                +String.join(",",rows)+" on duplicate key update seen_version=greatest(seen_version,values(seen_version)),seen_at=values(seen_at)",parameters.toArray());
    }

    private long actor(Authentication auth) {
        if(auth==null) throw new BusinessException(HttpStatus.UNAUTHORIZED,"LOGIN_REQUIRED","Vui lòng đăng nhập admin.");
        var ids=jdbc.queryForList("select id from users where username=? and upper(role)='ADMIN' and enabled=true",Long.class,auth.getName());
        if(ids.size()!=1) throw new BusinessException(HttpStatus.FORBIDDEN,"ACCESS_DENIED","Chỉ admin được xem thông báo quản lý.");
        return ids.getFirst();
    }

    private Snapshot snapshot(long actor) {
        var result=new ArrayList<Notice>();
        result.addAll(jdbc.query("""
                select b.id,b.booking_code,b.guest_name from bookings b
                left join admin_notification_reads n on n.user_id=? and n.kind='bookings' and n.resource_id=b.id
                where b.status='CONFIRMED' and (n.seen_version is null or n.seen_version<1)
                  and exists(select 1 from payments p where p.booking_id=b.id and p.purpose='DEPOSIT' and p.status='SUCCEEDED')
                order by b.id desc
                """,(rs,row)->new Notice("bookings",rs.getLong(1),rs.getLong(1),1,rs.getString(2),rs.getString(3)),actor));
        result.addAll(jdbc.query("""
                select o.id,o.order_code,o.guest_name from orders o
                left join admin_notification_reads n on n.user_id=? and n.kind='orders' and n.resource_id=o.id
                where o.status='NEW' and (n.seen_version is null or n.seen_version<1)
                  and (select coalesce(sum(p.amount),0) from payments p where p.order_id=o.id and p.status='SUCCEEDED')>=o.total_amount
                order by o.id desc
                """,(rs,row)->new Notice("orders",rs.getLong(1),rs.getLong(1),1,rs.getString(2),rs.getString(3)),actor));
        result.addAll(jdbc.query("""
                select i.id,b.id as booking_id,i.quantity,b.booking_code,i.product_name from booking_items i
                join bookings b on b.id=i.booking_id
                left join admin_notification_reads n on n.user_id=? and n.kind='loans' and n.resource_id=i.id
                where i.item_kind='LOAN' and i.status='HELD' and (n.seen_version is null or n.seen_version<i.quantity)
                  and b.status not in ('CANCELLED','EXPIRED','NO_SHOW','COMPLETED')
                order by i.id desc
                """,(rs,row)->new Notice("loans",rs.getLong(1),rs.getLong(2),rs.getInt(3),rs.getString(4),rs.getString(5)),actor));
        return new Snapshot(result);
    }
}
