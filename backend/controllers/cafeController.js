import Cafe from "../models/cafe.model.js";

const cafeController = async(req, res) => {
    try {
        const { selectedLocation, selectedCafeLocation } = req.query;

        if (typeof selectedCafeLocation !== 'string' || !selectedCafeLocation) {
  return res.status(400).json({ success: false, message: 'location is required' });
}

        if (typeof selectedLocation !== 'string' || !selectedLocation) {
  return res.status(400).json({ success: false, message: 'location is required' });
}

    if ( selectedLocation !== selectedCafeLocation ) return res.status(400).json({success: false, message: 'change your location'})

    const cafe = await Cafe.findOne({ location: selectedCafeLocation }).select('name cafeDescription images rating tables timeSlots isOpen closedReason').lean()

    if (!cafe) {
            return res.status(404).json({ success: false, message: 'Cafe not found in this location' });
        }
        
    if (!cafe.isOpen) return res.status(400).json({success: false, message: 'cafe closed', reason: cafe.closedReason})

    return res.status(200).json({ success: true, cafe: cafe })
    } catch (error) {
        console.error(error.message)
        return res.status(500).json({ success: false, message: 'internal server error' })

    }
}

export default cafeController
