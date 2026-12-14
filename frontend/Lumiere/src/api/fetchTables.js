import api from "../config/api.js";

const isValidDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
};

const fetchTables = async (branchId, date, slot) => {
  const id = String(branchId);

  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new Error("Invalid branch ID");
  }

  if (!isValidDate(date)) {
    throw new Error("Date must be a valid date in YYYY-MM-DD format");
  }

  if (typeof slot !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot)) {
    throw new Error("Slot must be in HH:mm format");
  }

  // Your backend uses Asia/Kolkata, so check against that timezone.
  const requestedAt = new Date(`${date}T${slot}:00+05:30`);
  if (requestedAt <= new Date()) {
    throw new Error("Choose a future date and time");
  }

  const response = await api.get(`/users/tables/${id}`, {
    params: { date, slot },
  });


  const tables = response.data?.data;

  if (!Array.isArray(tables)) {
    throw new Error("Unexpected tables response");
  }

  return tables;
};

export default fetchTables;