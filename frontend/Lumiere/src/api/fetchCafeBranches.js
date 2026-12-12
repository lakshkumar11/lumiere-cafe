// use this in a useQuery hook to fetch the cafe branches from the backend and store them in a client side cache.

import api from "../config/api"

const fetchCafeBranches = async () => {
    const response = await api.get('/branches');
    const branches = response.data?.data;

    if (!Array.isArray(branches)) {
        throw new Error("Unexpected branches response");
    }

    return branches;
}

export default fetchCafeBranches
