import api from "../config/api.js"

const fetchReservations = async () => {
    const response = await api.get('/get-bookings')
    return response.data.data
}

export default fetchReservations
