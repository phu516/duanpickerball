package com.pickleball.elo;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/elo/matches/{matchId}")
public class MatchRoomController {
    private final MatchRoomService rooms;

    public MatchRoomController(MatchRoomService rooms) { this.rooms = rooms; }

    @GetMapping(value = "/events", produces = org.springframework.http.MediaType.TEXT_EVENT_STREAM_VALUE)
    public org.springframework.http.ResponseEntity<org.springframework.web.servlet.mvc.method.annotation.SseEmitter> events(
            @PathVariable long matchId, Authentication authentication) {
        return org.springframework.http.ResponseEntity.ok()
                .header("Cache-Control", "no-store")
                .header("X-Accel-Buffering", "no")
                .body(rooms.subscribe(matchId, authentication == null ? null : authentication.getName()));
    }

    @GetMapping("/room")
    public MatchRoomService.Room room(@PathVariable long matchId, Authentication authentication,
            @RequestParam(defaultValue = "0") long afterId, @RequestParam(required = false) Long beforeId,
            jakarta.servlet.http.HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        return rooms.room(matchId, authentication == null ? null : authentication.getName(), afterId, beforeId);
    }

    @PostMapping("/messages")
    public MatchRoomService.Message send(@PathVariable long matchId, Authentication authentication,
                                        @RequestBody MatchRoomService.SendMessage request) {
        return rooms.send(matchId, authentication == null ? null : authentication.getName(), request);
    }
}
