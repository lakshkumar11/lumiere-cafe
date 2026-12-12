import api from "../config/api.js";

const fetchSchedule = async (branchId) => {
  const id = String(branchId);

  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new Error("Invalid branch ID");
  }

  const response = await api.get(`/schedule/${id}`);
  const schedule = response.data?.data;

  if (!Array.isArray(schedule)) {
    throw new Error("Unexpected schedule response");
  }

  return schedule;
};

export default fetchSchedule;