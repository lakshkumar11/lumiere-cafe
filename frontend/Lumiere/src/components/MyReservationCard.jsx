function MyReservationCard({ reservation }) {
  const dateLabel = reservation.date
    ? new Date(reservation.date).toLocaleDateString()
    : 'Date unavailable';

  return (
    <div className="reservation-card">
      <h3>{reservation.cafe_name ?? 'Unknown café'}</h3>
      <p>{dateLabel}</p>
      {reservation.time ? (
        <p>{reservation.time}</p>
      ) : (
        <p>Time unavailable</p>
      )}
      {reservation.number_of_people ? (
        <p>{reservation.number_of_people} people</p>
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