import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import fetchReservations from "../api/fetchReservations.js";
import cancelReservation from "../api/cancelReservation.js";
import MyReservationCard from "../components/MyReservationCard.jsx";
import { ErrorBoundary } from "react-error-boundary";
import ReservationCardFallback from "../errorBoundaryFallbacks/ReservationCardFallback.jsx";

const ReservationsPage = () => {
  const queryClient = useQueryClient();
  const cancelKeys = useRef(new Map());
  const [cancelFeedback, setCancelFeedback] = useState(null);

  const {
    data: reservations = [],
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["reservations"],
    queryFn: fetchReservations,
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId) => {
      const key = cancelKeys.current.get(String(bookingId));
      return cancelReservation(bookingId, key);
    },
    onSuccess: (result, bookingId) => {
      cancelKeys.current.delete(String(bookingId));

      const refund = result.refund;
      setCancelFeedback({
        kind: "success",
        message: refund?.amount
          ? `Booking cancelled. Refund of ₹${refund.amount} is ${refund.status}.`
          : "Booking cancelled. No refund is due for this booking.",
      });

      queryClient.invalidateQueries({ queryKey: ["reservations"] });
    },
    onError: (requestError) => {
      setCancelFeedback({
        kind: "error",
        message:
          requestError.response?.data?.message ??
          "Could not cancel the booking. Please try again.",
      });
    },
  });

  const handleCancel = (bookingId) => {
    if (
      !window.confirm(
        "Are you sure you want to cancel this booking? The refund depends on how soon the visit is."
      )
    ) {
      return;
    }

    const id = String(bookingId);

    // Keep the same key if the request needs to be retried.
    if (!cancelKeys.current.has(id)) {
      cancelKeys.current.set(id, crypto.randomUUID());
    }

    setCancelFeedback(null);
    cancelMutation.mutate(bookingId);
  };

  if (isPending) {
    return <p role="status">Loading reservations…</p>;
  }

  if (isError) {
    return (
      <section>
        <h2>Unable to load reservations</h2>
        <p role="alert">{error.message}</p>
        <button type="button" onClick={() => refetch()}>
          Try again
        </button>
      </section>
    );
  }

  return (
    <main>
      <h1>Your Booking History</h1>

      {cancelFeedback && (
        <p role={cancelFeedback.kind === "error" ? "alert" : "status"}>
          {cancelFeedback.message}
        </p>
      )}

      {reservations.length === 0 ? (
        <p>You have no reservations yet.</p>
      ) : (
        <ul>
          {reservations.map((reservation) => (
            <ErrorBoundary
              key={reservation.id}
              FallbackComponent={ReservationCardFallback}
            >
              <MyReservationCard
                details={reservation}
                onCancel={handleCancel}
                isCancelling={
                  cancelMutation.isPending &&
                  String(cancelMutation.variables) === String(reservation.id)
                }
              />
            </ErrorBoundary>
          ))}
        </ul>
      )}
    </main>
  );
};

export default ReservationsPage;