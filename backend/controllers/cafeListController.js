import Cafe from '../models/cafe.model.js';

const cafeListController = async (req, res) => {


    try {
        const cafes = await Cafe.find().select('name images rating tables location isOpen closedReason').lean()

        const openCafes = cafes.filter((c) => c.isOpen === true)

        const closedCafes = cafes.filter((c) => c.isOpen === false)

    return res.status(200).json({success: true, openCafes, closedCafes})
    } catch (error) {
        console.error(error.message)
        return res.status(500).json({success: false, message: 'internal server failure'})
    }
}

export default cafeListController
