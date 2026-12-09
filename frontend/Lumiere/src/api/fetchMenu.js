import api from "../config/api.js";

const fetchMenu = async( branchId, signal ) => {
   const response = await api.get(`/menu/${branchId}`, { signal })
   return response.data.data
}

export default fetchMenu
