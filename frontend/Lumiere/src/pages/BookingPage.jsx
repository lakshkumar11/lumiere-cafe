import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../config/api.js";
import fetchCafeBranches from "../api/fetchCafeBranches.js";
import fetchSchedule from "../api/fetchSchedule.js";
import fetchTables from "../api/fetchTables.js";
import "./BookingPage.css";

let razorpayScriptPromise;

const loadRazorpay = () => {
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      razorpayScriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
};

const formatPrice = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

const formatDate = (value) => {
  const dateOnly = typeof value === "string" ? value.slice(0, 10) : "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
  if (!match) return "Date unavailable";

  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, 12);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
};

const formatExpiry = (value) => {
  if (!value) return "soon";
  return new Date(value).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
};

const getErrorMessage = (error) =>
  error?.response?.data?.message || error?.message || "Something went wrong. Please try again.";

const BookingPage = () => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    cafeId: "",
    date: "",
    slot: "",
    partySize: "2",
  });
  const [selectedTables, setSelectedTables] = useState([]);
  const [paymentFeedback, setPaymentFeedback] = useState(null);
  const [paymentSubmitted, setPaymentSubmitted] = useState(false);
  const createBookingAttempt = useRef(null);

  const cafeQuery = useQuery({
    queryKey: ["cafeBranches"],
    queryFn: fetchCafeBranches,
  });

  const scheduleQuery = useQuery({
    queryKey: ["schedule", form.cafeId],
    queryFn: () => fetchSchedule(form.cafeId),
    enabled: Boolean(form.cafeId),
  });

  const tablesQuery = useQuery({
    queryKey: ["tablesMap", form.cafeId, form.date, form.slot],
    queryFn: () => fetchTables(form.cafeId, form.date, form.slot),
    enabled: Boolean(form.cafeId && form.date && form.slot),
  });

  const createBookingMutation = useMutation({
    mutationFn: async ({ bookingDetails, idempotencyKey }) => {
      const response = await api.post("/users/create-booking", bookingDetails, {
        headers: { "Idempotency-Key": idempotencyKey },
      });
      return response.data;
    },
    onSuccess: (booking) => {
      createBookingAttempt.current = null;
      setPaymentSubmitted(false);
      void queryClient.invalidateQueries({ queryKey: ["reservations"] });
      setPaymentFeedback(
        booking.amount === 0
          ? { kind: "success", message: "Your table is confirmed. We look forward to seeing you." }
          : { kind: "info", message: "Your table is held for 10 minutes. Complete payment to confirm the booking." }
      );
    },
    onError: (error) => {
      // The server guarantees this response means the order setup failed and
      // the held tables were released, so a new attempt needs a fresh key.
      if (error?.response?.data?.code === "PAYMENT_ORDER_FAILED") {
        createBookingAttempt.current = null;
      }
    },
  });

  const cafes = cafeQuery.data ?? [];
  const schedule = scheduleQuery.data ?? [];
  const tables = tablesQuery.data ?? [];
  const selectedDay = schedule.find((day) => day.date === form.date);
  const slots = selectedDay?.slots ?? [];
  const selectedTableRows = tables.filter((table) =>
    selectedTables.includes(Number(table.id))
  );
  const selectedSeatCount = selectedTableRows.reduce(
    (total, table) => total + Number(table.seats),
    0
  );
  const selectedPrice = selectedTableRows.reduce(
    (total, table) => total + Number(table.price),
    0
  );
  const partySize = Number(form.partySize);
  const selectedTablesAvailable =
    selectedTableRows.length === selectedTables.length &&
    selectedTableRows.every((table) => table.available);
  const seatsFit =
    selectedTablesAvailable &&
    selectedSeatCount >= partySize &&
    selectedSeatCount - partySize < 2;
  const booking = createBookingMutation.data;

  const setField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setPaymentFeedback(null);
    createBookingMutation.reset();
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!seatsFit || selectedTableRows.length === 0) return;

    setPaymentFeedback(null);
    const bookingDetails = {
      cafeId: Number(form.cafeId),
      date: form.date,
      slot: form.slot,
      partySize,
      tableIds: [...selectedTables].map(Number).sort((a, b) => a - b),
    };
    const requestSignature = JSON.stringify(bookingDetails);
    if (createBookingAttempt.current?.signature !== requestSignature) {
      createBookingAttempt.current = {
        signature: requestSignature,
        key: crypto.randomUUID(),
      };
    }

    createBookingMutation.mutate({
      bookingDetails,
      idempotencyKey: createBookingAttempt.current.key,
    });
  };

  const readBookingStatus = async (bookingId) => {
    const response = await api.get("/users/get-bookings");
    const currentBooking = (response.data?.data ?? []).find(
      (item) => String(item.id) === String(bookingId)
    );
    return currentBooking?.status ?? null;
  };

  const refreshBookingStatus = async () => {
    if (!booking?.bookingId) return;
    setPaymentFeedback({ kind: "info", message: "Checking your payment status…" });

    try {
      const status = await readBookingStatus(booking.bookingId);
      await queryClient.invalidateQueries({ queryKey: ["reservations"] });
      if (status === "confirmed") {
        setPaymentSubmitted(false);
        setPaymentFeedback({ kind: "success", message: "Payment received. Your table is confirmed." });
      } else if (status === "cancelled") {
        setPaymentSubmitted(false);
        setPaymentFeedback({ kind: "error", message: "This booking was cancelled. Please contact the cafe if you need help with a payment." });
      } else {
        setPaymentFeedback({
          kind: "info",
          message: paymentSubmitted
            ? "Payment is still being confirmed. Check again in a moment."
            : "Payment has not been confirmed yet. Complete checkout before the table hold expires.",
        });
      }
    } catch (error) {
      setPaymentFeedback({ kind: "error", message: getErrorMessage(error) });
    }
  };

  const waitForBookingConfirmation = async (bookingId) => {
    setPaymentSubmitted(true);
    setPaymentFeedback({ kind: "info", message: "Payment submitted. Confirming your booking…" });

    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        const status = await readBookingStatus(bookingId);
        if (status === "confirmed") {
          setPaymentSubmitted(false);
          await queryClient.invalidateQueries({ queryKey: ["reservations"] });
          setPaymentFeedback({ kind: "success", message: "Payment received. Your table is confirmed." });
          return;
        }
        if (status === "cancelled") {
          setPaymentSubmitted(false);
          await queryClient.invalidateQueries({ queryKey: ["reservations"] });
          setPaymentFeedback({ kind: "error", message: "This booking was cancelled. Please contact the cafe if you need help with a payment." });
          return;
        }
      } catch {
        // Keep checking briefly; the payment webhook may still be processing.
      }

      if (attempt < 9) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
    }

    setPaymentFeedback({
      kind: "info",
      message: "Your payment was submitted. Confirmation is taking longer than usual; check your bookings in a moment.",
    });
  };

  const openCheckout = async () => {
    if (!booking?.orderId || paymentSubmitted) return;
    if (!booking.keyId) {
      setPaymentFeedback({ kind: "error", message: "Online payment is not available right now. Please contact the cafe." });
      return;
    }

    setPaymentFeedback({ kind: "info", message: "Opening secure checkout…" });
    const loaded = await loadRazorpay();
    if (!loaded) {
      setPaymentFeedback({ kind: "error", message: "Checkout could not load. Check your connection and try again." });
      return;
    }

    let paymentReturned = false;
    let failedPayment = false;
    const checkout = new window.Razorpay({
      key: booking.keyId,
      amount: Number(booking.amount) * 100,
      currency: "INR",
      name: "Lumière Café",
      description: "Table reservation",
      order_id: booking.orderId,
      notes: { bookingId: String(booking.bookingId) },
      handler: () => {
        paymentReturned = true;
        setPaymentSubmitted(true);
        void waitForBookingConfirmation(booking.bookingId);
      },
      modal: {
        ondismiss: () => {
          if (!paymentReturned && !failedPayment) {
            setPaymentFeedback({
              kind: "info",
              message: "Checkout was closed. Your table remains held until " + formatExpiry(booking.holdExpiresAt) + ". You can reopen checkout below.",
            });
          }
        },
      },
    });

    checkout.on("payment.failed", (event) => {
      failedPayment = true;
      setPaymentSubmitted(false);
      const message = event?.error?.description || "Payment did not go through. You can try checkout again.";
      setPaymentFeedback({ kind: "error", message });
    });
    checkout.open();
  };

  const startAnotherBooking = () => {
    createBookingMutation.reset();
    setForm({ cafeId: "", date: "", slot: "", partySize: "2" });
    setSelectedTables([]);
    setPaymentFeedback(null);
    setPaymentSubmitted(false);
  };

  const bookingFinished =
    booking?.amount === 0 ||
    paymentFeedback?.kind === "success" ||
    paymentFeedback?.kind === "error" && paymentFeedback.message.startsWith("This booking was cancelled");

  return (
    <main className="booking-page">
      <header className="booking-hero">
        <p className="booking-eyebrow">A table is waiting</p>
        <h1>Reserve your table</h1>
        <p>Choose a café, find a time that suits you, and we’ll take care of the rest.</p>
      </header>

      {booking ? (
        <section className="booking-card booking-result" aria-labelledby="booking-result-title">
          <p className="booking-step-label">Reservation {booking.bookingId}</p>
          <h2 id="booking-result-title">
            {paymentFeedback?.kind === "success" ? "You’re booked" : bookingFinished ? "Reservation update" : "Your table is held"}
          </h2>
          <dl className="booking-summary">
            <div><dt>Café</dt><dd>{cafes.find((cafe) => String(cafe.id) === form.cafeId)?.name || "Lumière Café"}</dd></div>
            <div><dt>Date and time</dt><dd>{formatDate(form.date)} · {form.slot}</dd></div>
            <div><dt>Guests</dt><dd>{partySize}</dd></div>
            <div><dt>Tables</dt><dd>{selectedTableRows.map((table) => table.label || "Table " + table.id).join(", ")}</dd></div>
            <div><dt>Total</dt><dd>{formatPrice(booking.amount)}</dd></div>
          </dl>
          {paymentFeedback && (
            <p className={"booking-notice booking-notice--" + paymentFeedback.kind} role={paymentFeedback.kind === "error" ? "alert" : "status"}>
              {paymentFeedback.message}
            </p>
          )}
          {booking.orderId && paymentFeedback?.kind !== "success" && (
            <div className="booking-actions">
              {!paymentSubmitted && (
                <button className="booking-button" type="button" onClick={openCheckout}>
                  {paymentFeedback?.kind === "error" ? "Try payment again" : "Pay " + formatPrice(booking.amount)}
                </button>
              )}
              <button className="booking-button booking-button--secondary" type="button" onClick={refreshBookingStatus}>
                Check payment status
              </button>
            </div>
          )}
          {bookingFinished && (
            <button className="booking-button booking-button--secondary" type="button" onClick={startAnotherBooking}>
              Make another reservation
            </button>
          )}
        </section>
      ) : (
        <form className="booking-card booking-form" onSubmit={handleSubmit}>
          <section className="booking-section" aria-labelledby="booking-details-title">
            <p className="booking-step-label">01 · Your visit</p>
            <h2 id="booking-details-title">When would you like to come?</h2>

            <div className="booking-fields">
              <div className="booking-field">
                <label htmlFor="cafeId">Café branch</label>
                <select
                  id="cafeId"
                  value={form.cafeId}
                  required
                  onChange={(event) => {
                    setForm((current) => ({ ...current, cafeId: event.target.value, date: "", slot: "" }));
                    setSelectedTables([]);
                    setPaymentFeedback(null);
                    createBookingMutation.reset();
                  }}
                >
                  <option value="">Choose a café</option>
                  {cafes.map((cafe) => (
                    <option key={cafe.id} value={cafe.id}>{cafe.name} · {cafe.city}</option>
                  ))}
                </select>
                {cafeQuery.isLoading && <p className="booking-help" role="status">Loading cafés…</p>}
                {cafeQuery.isError && (
                  <p className="booking-inline-error" role="alert">
                    {getErrorMessage(cafeQuery.error)} <button type="button" onClick={() => cafeQuery.refetch()}>Try again</button>
                  </p>
                )}
              </div>

              <div className="booking-field">
                <label htmlFor="date">Date</label>
                <select
                  id="date"
                  value={form.date}
                  required
                  disabled={!form.cafeId || scheduleQuery.isLoading || schedule.length === 0}
                  onChange={(event) => {
                    setForm((current) => ({ ...current, date: event.target.value, slot: "" }));
                    setSelectedTables([]);
                    setPaymentFeedback(null);
                    createBookingMutation.reset();
                  }}
                >
                  <option value="">Choose a date</option>
                  {schedule.map((day) => (
                    <option key={day.date} value={day.date}>{formatDate(day.date)}</option>
                  ))}
                </select>
                {!form.cafeId && <p className="booking-help">Choose a branch first.</p>}
                {scheduleQuery.isLoading && <p className="booking-help" role="status">Loading dates…</p>}
                {scheduleQuery.isError && <p className="booking-inline-error" role="alert">{getErrorMessage(scheduleQuery.error)}</p>}
                {form.cafeId && scheduleQuery.isSuccess && schedule.length === 0 && (
                  <p className="booking-help">No upcoming dates are available for this branch.</p>
                )}
              </div>

              <div className="booking-field">
                <label htmlFor="slot">Time</label>
                <select
                  id="slot"
                  value={form.slot}
                  required
                  disabled={!form.date || slots.length === 0}
                  onChange={(event) => {
                    setField("slot", event.target.value);
                    setSelectedTables([]);
                  }}
                >
                  <option value="">Choose a time</option>
                  {slots.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
                </select>
                {form.date && slots.length === 0 && <p className="booking-help">No times are available for this date.</p>}
              </div>

              <div className="booking-field">
                <label htmlFor="partySize">Party size</label>
                <select
                  id="partySize"
                  value={form.partySize}
                  required
                  onChange={(event) => {
                    setField("partySize", event.target.value);
                    setSelectedTables([]);
                  }}
                >
                  {Array.from({ length: 40 }, (_, index) => index + 1).map((size) => (
                    <option key={size} value={size}>{size} {size === 1 ? "guest" : "guests"}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {form.cafeId && form.date && form.slot && (
            <section className="booking-section" aria-labelledby="table-choice-title">
              <p className="booking-step-label">02 · Your table</p>
              <h2 id="table-choice-title">Choose a table for {partySize}</h2>
              <p className="booking-help">You can select more than one table if needed. We’ll show the total before you pay.</p>

              {tablesQuery.isLoading && <p className="booking-loading" role="status">Checking table availability…</p>}
              {tablesQuery.isError && (
                <div className="booking-inline-error" role="alert">
                  <span>{getErrorMessage(tablesQuery.error)}</span>
                  <button type="button" onClick={() => tablesQuery.refetch()}>Refresh availability</button>
                </div>
              )}
              {tablesQuery.isSuccess && tables.length === 0 && <p className="booking-help">No tables are available for this time.</p>}
              {tables.length > 0 && !tables.some((table) => table.available) && (
                <p className="booking-help">All tables are taken for this time. Choose another slot.</p>
              )}

              {tables.length > 0 && (
                <fieldset className="table-options">
                  <legend className="visually-hidden">Available tables</legend>
                  {tables.map((table) => {
                    const tableId = Number(table.id);
                    const checked = selectedTables.includes(tableId);
                    return (
                      <label className={"table-option" + (table.available ? "" : " table-option--unavailable") + (checked ? " table-option--selected" : "")} key={tableId}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!table.available && !checked}
                          onChange={() => {
                            setSelectedTables((current) =>
                              checked ? current.filter((id) => id !== tableId) : [...current, tableId]
                            );
                            createBookingMutation.reset();
                          }}
                        />
                        <span className="table-option__copy">
                          <strong>{table.label || "Table " + tableId}</strong>
                          <span>{table.seats} seats · {formatPrice(table.price)}</span>
                        </span>
                        <span className="table-option__status">{table.available ? "Available" : "Taken"}</span>
                      </label>
                    );
                  })}
                </fieldset>
              )}

              {selectedTables.length > 0 && !seatsFit && (
                <p className="booking-inline-error" role="status">
                  Choose a combination with enough seats and no more than one spare seat. Selected: {selectedSeatCount} seats.
                </p>
              )}
              {seatsFit && selectedTables.length > 0 && (
                <p className="booking-total">Estimated total <strong>{formatPrice(selectedPrice)}</strong></p>
              )}
            </section>
          )}

          {createBookingMutation.isError && (
            <div className="booking-notice booking-notice--error" role="alert">
              {getErrorMessage(createBookingMutation.error)}
              <button type="button" onClick={() => tablesQuery.refetch()}>Refresh availability</button>
            </div>
          )}

          <button
            className="booking-button booking-submit"
            type="submit"
            disabled={!form.cafeId || !form.date || !form.slot || !seatsFit || createBookingMutation.isPending}
          >
            {createBookingMutation.isPending ? "Reserving your table…" : "Continue to payment"}
          </button>
          <p className="booking-footnote">Your booking is confirmed once payment is complete. Table availability is checked again when you reserve.</p>
        </form>
      )}
    </main>
  );
};

export default BookingPage;
