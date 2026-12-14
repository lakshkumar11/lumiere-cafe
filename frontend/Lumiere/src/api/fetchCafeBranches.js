import api from "../config/api.js";

const fetchCafeBranches = async () => {
  const response = await api.get("/users/cafe-list");
  const cafes = response.data?.cafes;

  if (!Array.isArray(cafes)) {
    throw new Error("Unexpected café list response");
  }

  return cafes;
};

export default fetchCafeBranches;
