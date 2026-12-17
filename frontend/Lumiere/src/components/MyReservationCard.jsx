const formatDate = (value) => {
  if (typeof value !== 'string') return 'Date unavailable';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return 'Date unavailable';

  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatPrice = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

function MyReservationCard({ details, onCancel, isCancelling = false }) {
  const time = details.slot ? String(details.slot).slice(0, 5) : 'Time unavailable';
  return (
    <li className="reservation-card">
      <article>
        <h2>{details.name ?? 'Unknown café'}</h2>
        <p>{formatDate(details.date)}</p>
        <p>{time}</p>
        {details.party_size != null && <p>{details.party_size} guests</p>}
        <p>{formatPrice(details.amount)}</p>
        <p>Status: {details.status ?? 'Unavailable'}</p>
        {details.status === 'confirmed' && onCancel && (
          <button
            type="button"
            onClick={() => onCancel(details.id)}
            disabled={isCancelling}
          >
            {isCancelling ? 'Cancelling…' : 'Cancel reservation'}
          </button>
        )}
      </article>
    </li>
  );
}

export default MyReservationCard;