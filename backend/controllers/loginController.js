import User from '../models/user.model.js';
import bcrypt from 'bcryptjs';
const loginController = async(req, res) => {
    console.log(req.body.password)
    try {
        const { email, password } = req.body
    
        if (!email || !password) return res.status(400).json({message: 'all fields are required', success: false})
    
        const isExist = await User.findOne({email}).select("+password")
    
        if (!isExist || isExist?.isVerified !== true) return res.status(400).json({message: 'redirect register', success: false})
    
        const isPasswordCorrect = await isExist.comparePassword(password)
    
        if (!isPasswordCorrect) return res.status(400).json({message: 'incorrect password. please try again', success: false})
    
        const accessToken = await isExist.generateAccessToken()
        const refreshToken = await isExist.generateRefreshToken()

        const hashedRefreshToken = await bcrypt.hash(refreshToken, 10)

        const isProduction = process.env.NODE_ENV === 'production'
    
        res.cookie('accessToken',  accessToken, {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
        maxAge: 15 * 60 * 1000
        })
    
        res.cookie('refreshToken',  refreshToken, {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000
        })

        isExist.refreshToken = hashedRefreshToken
        isExist.refreshTokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

        await isExist.save()
    
        return res.status(200).json({message: 'user logged in successfully', success: true})
    } catch (error) {
        console.error(error)
        return res.status(500).json({message: 'internal server error', success: false})
    }
}

export default loginController
