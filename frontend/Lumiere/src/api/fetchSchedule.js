import api from "../config/api.js";

const normalizeDate = (value) => {
  if (typeof value !== "string") return null;

  const match = /^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/.exec(value);
  if (!match) return null;

  const date = match[1];
  const parsed = new Date(date + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return null;
  }

  return date;
};

const fetchSchedule = async (branchId) => {
  const id = String(branchId);

  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new Error("Invalid branch ID");
  }

  const response = await api.get(`/users/schedule/${id}`);
  const schedule = response.data?.data;

  if (!Array.isArray(schedule)) {
    throw new Error("Unexpected schedule response");
  }

  return schedule.map((day) => {
    const date = normalizeDate(day?.date);
    if (!date || !Array.isArray(day?.slots)) {
      throw new Error("Unexpected schedule row");
    }

    return { ...day, date };
  });
};

export default fetchSchedule;
