import sendMail from "../utils/nodemailer.js";
import User from '../models/user.model.js';
import crypto from 'crypto';

const registerController = async (req, res) => {
    try {
        const {username, email, password} = req.body
    
        if (!username || !email || !password) {
            return res.status(400).json({message: 'all fields are required', success: false})
        }
    
        const isExists = await User.findOne({email})
    
        if (isExists) return res.status(400).json({message: 'user already exists', success: false})
    
        const rawToken = crypto.randomBytes(32).toString('hex')
    
        const emailVerificationToken = crypto.createHash('sha256').update(rawToken).digest('hex')
    
        const verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${rawToken}`
    
        await User.create({username, email, password, isVerified: false, emailVerificationToken, emailVerificationTokenExpiry: new Date(Date.now() + 3600000)})
    
        await sendMail(email, 'Email verification process', 'Please Verify your email', `<a href=${verificationUrl} >Click Here</a>`)
    
        return res.status(201).json({ success: true ,message: 'user registered successfuly. please verify your email'})
    } catch (error) {
        console.error(error)
        return res.status(500).json({message: 'Internal server error', success: false})
    }





}

export default registerController
