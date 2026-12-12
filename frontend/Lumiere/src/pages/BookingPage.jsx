import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import api from "../config/api.js";
import fetchCafeBranches from "../api/fetchCafeBranches.js";
import fetchSchedule from "../api/fetchSchedule.js";
import fetchTables from "../api/fetchTables.js";

const BookingPage = () => {
  const [form, setForm] = useState({
    cafeId: "",
    date: "",
    slot: "",
    partySize: "1",
  });
  const [selectedTables, setSelectedTables] = useState([]);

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
    mutationFn: async (bookingDetails) => {
      // Adjust this path if your api baseURL already includes "/api/users".
      const response = await api.post(
        "/users/create-booking",
        bookingDetails
      );
      return response.data;
    },
  });

  const cafes = cafeQuery.data ?? [];
  const schedule = scheduleQuery.data ?? [];
  const tables = tablesQuery.data ?? [];
  const selectedDay = schedule.find((day) => day.date === form.date);
  const slots = selectedDay?.slots ?? [];

  const selectedSeatCount = tables
    .filter((table) => selectedTables.includes(Number(table.id)))
    .reduce((total, table) => total + Number(table.seats), 0);

  const partySize = Number(form.partySize);
  const seatsFit =
    selectedSeatCount >= partySize &&
    selectedSeatCount - partySize < 2;

  const handleSubmit = (event) => {
    event.preventDefault();

    createBookingMutation.mutate({
      cafeId: Number(form.cafeId),
      date: form.date,
      slot: form.slot,
      partySize,
      tableIds: selectedTables,
    });
  };

  const toggleTable = (tableId) => {
    setSelectedTables((current) =>
      current.includes(tableId)
        ? current.filter((id) => id !== tableId)
        : [...current, tableId]
    );
  };

  return (
    <>
      <header>
        <h1>Book your table</h1>
      </header>

      <main>
        <form onSubmit={handleSubmit}>
          <label htmlFor="cafeId">Café branch</label>
          <select
            id="cafeId"
            value={form.cafeId}
            required
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                cafeId: event.target.value,
                date: "",
                slot: "",
              }));
              setSelectedTables([]);
            }}
          >
            <option value="">Choose a café</option>
            {cafes.map((cafe) => (
              <option key={cafe.id} value={cafe.id}>
                {cafe.name}
              </option>
            ))}
          </select>

          {cafeQuery.isLoading && <p>Loading cafés…</p>}
          {cafeQuery.isError && <p>Could not load cafés.</p>}

          <label htmlFor="date">Date</label>
          <select
            id="date"
            value={form.date}
            required
            disabled={!form.cafeId}
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                date: event.target.value,
                slot: "",
              }));
              setSelectedTables([]);
            }}
          >
            <option value="">Choose a date</option>
            {schedule.map((day) => (
              <option key={day.date} value={day.date}>
                {day.date}
              </option>
            ))}
          </select>

          {scheduleQuery.isLoading && <p>Loading dates…</p>}
          {scheduleQuery.isError && <p>Could not load the schedule.</p>}

          <label htmlFor="slot">Time</label>
          <select
            id="slot"
            value={form.slot}
            required
            disabled={!form.date}
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                slot: event.target.value,
              }));
              setSelectedTables([]);
            }}
          >
            <option value="">Choose a time</option>
            {slots.map((slot) => (
              <option key={slot} value={slot}>
                {slot}
              </option>
            ))}
          </select>

          <label htmlFor="partySize">Party size</label>
          <select
            id="partySize"
            value={form.partySize}
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                partySize: event.target.value,
              }));
              setSelectedTables([]);
            }}
          >
            {Array.from({ length: 40 }, (_, index) => index + 1).map((size) => (
              <option key={size} value={size}>
                {size} {size === 1 ? "guest" : "guests"}
              </option>
            ))}
          </select>

          {tablesQuery.isLoading && <p>Loading tables…</p>}
          {tablesQuery.isError && <p>Could not load tables.</p>}

          {tables.length > 0 && (
            <fieldset>
              <legend>Choose your table</legend>

              {tables.map((table) => {
                const tableId = Number(table.id);

                return (
                  <label key={tableId}>
                    <input
                      type="checkbox"
                      checked={selectedTables.includes(tableId)}
                      disabled={table.available === false}
                      onChange={() => toggleTable(tableId)}
                    />
                    Table {tableId} — {table.seats} seats
                    {table.available === false && " (unavailable)"}
                  </label>
                );
              })}
            </fieldset>
          )}

          {selectedTables.length > 0 && !seatsFit && (
            <p>
              Select tables with enough seats, but no more than one extra seat.
            </p>
          )}

          <button
            type="submit"
            disabled={
              !form.cafeId ||
              !form.date ||
              !form.slot ||
              selectedTables.length === 0 ||
              !seatsFit ||
              createBookingMutation.isPending
            }
          >
            {createBookingMutation.isPending
              ? "Creating booking…"
              : "Continue to checkout"}
          </button>

          {createBookingMutation.isError && (
            <p>
              {createBookingMutation.error.response?.data?.message ??
                createBookingMutation.error.message}
            </p>
          )}

          {createBookingMutation.data?.orderId && (
            <p>Booking held. Continue to payment to confirm it.</p>
          )}
        </form>
      </main>
    </>
  );
};

export default BookingPage;