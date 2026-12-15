export default function MatchTeams({ members, playerId, showAcceptance = false }) {
  return <div className="elo-match-teams">{['A', 'B'].map(team => {
    const players = members.filter(member => member.team === team);
    const average = players.length ? Math.round(players.reduce((sum, member) => sum + member.rating, 0) / players.length) : 0;
    return <div className="elo-match-team" key={team}><h3>Đội {team} <small>· Elo TB {average}</small></h3><ul>{players.map(member => <li key={member.playerId}>
      <strong>{member.fullName}{member.playerId === playerId ? ' (Bạn)' : ''}</strong>
      <span>Elo {member.rating}{showAcceptance ? ` · ${member.accepted ? 'Đã xác nhận' : 'Chờ xác nhận'}` : ''}</span>
    </li>)}</ul></div>;
  })}</div>;
}
