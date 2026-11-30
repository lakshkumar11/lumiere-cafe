import crypto from 'crypto';
import User from '../models/user.model.js';

const emailVerifyController = async(req, res) => {
   try {
     const {token} = req.body
 
     if (!token) return res.status(400).json({message: 'token not found. email cannot be verified', success: false})
 
     const hashed = crypto.createHash('sha256').update(token).digest('hex')

     console.log(hashed)
 
     const user = await User.findOne({emailVerificationToken: hashed})
 
     if (!user || user?.emailVerificationTokenExpiry < new Date(Date.now())) return res.status(400).json({message: 'user not found or verification token must be expired'})
 
     user.isVerified = true
     user.emailVerificationToken = undefined
     user.emailVerificationTokenExpiry = undefined
 
     await user.save()
 
     return res.status(200).json({message: 'email has been verified successfuly', success: true})
   } catch (error) {
    console.error(error)
    return res.status(500).json({message: 'internal server error', success: false})
   }

}

export default emailVerifyController
