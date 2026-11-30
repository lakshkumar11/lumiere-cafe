import jwt from 'jsonwebtoken'
import User from '../models/user.model.js'
import bcrypt from 'bcryptjs'

const refreshController = async(req, res) => {
    try {
        // 1. extract refresh token from the cookies
        const token = req.cookies.refreshToken
        // 2. check if the refresh token is present
        if (!token) return res.status(401).json({message: 'refresh token is required', success: false})
        // 3. verify the refresh token signature and expiration
        const decoded = jwt.verify(token, process.env.REFRESH_SECRET)
        // 4. check if the user exists in the database
        const user = await User.findById(decoded.id)
        if (!user) return res.status(401).json({message: 'user not found', success: false})
        // 5. check if the refresh token matches the one stored in the database
        const isRefreshTokenValid = await bcrypt.compare(token, user.refreshToken)
        if (!isRefreshTokenValid) return res.status(401).json({message: 'invalid refresh token', success: false})
    
        // 6. generate a new access token
        const accessToken = await user.generateAccessToken()
        // 7. save the access token in the cookies
        const isProduction = process.env.NODE_ENV === 'production'
        res.cookie('accessToken', accessToken, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            maxAge: 15 * 60 * 1000
        })
        // 6. generate a new refresh token
        const refreshToken = await user.generateAccessToken()
        // 7. save the refesh token in the cookies
        res.cookie('refreshToken', refreshToken, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            maxAge: 7 * 24 * 60 * 60 * 1000
        })
        // 8. return a success response
        return res.status(200).json({message: 'access token refreshed successfully', success: true})
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            return res.status(401).json({
                success: false,
                message: "Refresh token expired",
            });
        }

        if (error instanceof jwt.JsonWebTokenError) {
            return res.status(401).json({
                success: false,
                message: "Invalid refresh token",
            });
        }
        console.error(error)
        return res.status(500).json({message: 'internal server error from refresh controller', success: false})
    }
}

export default refreshController
