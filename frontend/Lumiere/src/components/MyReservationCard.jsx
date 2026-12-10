function MyReservationCard({ reservation }) {
  const dateLabel = reservation.date
    ? new Date(reservation.date).toLocaleDateString()
    : 'Date unavailable';

  return (
    <div className="reservation-card">
      <h3>{reservation.name ?? 'Unknown café'}</h3>
      <p>{dateLabel}</p>
      {reservation.slot ? (
        <p>{reservation.slot}</p>
      ) : (
        <p>Time unavailable</p>
      )}
      {reservation.party_size ? (
        <p>{reservation.party_size} people</p>
      ) : (
        <p>Number of people unavailable</p>
      )}
      {reservation.status ? (
        <p>Status: {reservation.status}</p>
      ) : (
        <p>Status unavailable</p>
      )}    
    </div>
  );
}

export default MyReservationCard;
