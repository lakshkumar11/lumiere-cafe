import nodemailer from 'nodemailer';

const sendMail = async(to, subject, text, html) => {
    try {

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.USER_EMAIL,
                pass: process.env.USER_PASS
            }
        })
    
        await transporter.sendMail({
            from: process.env.USER_EMAIL,
            to,
            subject,
            text,
            html
        })
    
        return true
    } catch (error) {
        console.error('error while sending mail', error)
        throw new Error(
            'failed to send the mail'
        )
    }
}

export default sendMail;
