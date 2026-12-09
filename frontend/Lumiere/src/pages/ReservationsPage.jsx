import  fetchReservations  from "../api/fetchReservations.js";
import { useQuery } from "@tanstack/react-query";
import MyReservationCard from "../components/MyReservationCard.jsx";
import { ErrorBoundary } from "react-error-boundary";
import ReservationCardFallback from "../errorBoundaryFallbacks/ReservationCardFallback.jsx";

const ReservationsPage = () => {
  const {
    data: reservations = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["reservations"],
    queryFn: fetchReservations,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  if (isLoading) {
    return <p role="status">Loading reservations...</p>;
  }

  if (isError) {
    return (
      <section>
        <h2>Unable to load reservations</h2>
        <p role="alert">{error.message}</p>
        <button onClick={() => refetch()}>Try Again</button>
      </section>
    );
  }

  return (
    <>
      <h1>Your Booking History</h1>
      <section>
        {reservations.length === 0 ? (
          <p>You have no reservations yet.</p>
        ) : (
          <ul>
            {reservations.map((reservation) => (
              <ErrorBoundary
                key={reservation.id}
                FallbackComponent={ReservationCardFallback}
              >
                <li>
                  <MyReservationCard reservation={reservation} />
                </li>
              </ErrorBoundary>
            ))}
          </ul>
        )}
      </section>
    </>
  );
};

export default ReservationsPage;
