import jwt from 'jsonwebtoken';

export const loggedIn = async(req, res, next) => {
    try {
        const { accessToken: token } = req.cookies

    // validate the token

    if (!token) {
        return res.status(401).json({message: 'token not found!'})
    }

    // verify the token signature

    const decoded = jwt.verify(token, process.env.ACCESS_SECRET)

    // validate the result

    if (!decoded?.id) {
        return res.status(401).json({message: 'invalid token!'})
    }

    // attach the id from the token payload to the req.user

    req.user = {id: decoded.id, role: decoded.role}

    next()
    } catch (error) {
        const message =
            error.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
        return res.status(401).json({ success: false, message });
    }
}


export const isAdmin = async(req, res, next) => {
    
        const {role} = req.user
    if (!role || role !== 'admin') {
        return res.status(403).json({success: false, message: 'role should be present'})
    }

    next()
    

}


