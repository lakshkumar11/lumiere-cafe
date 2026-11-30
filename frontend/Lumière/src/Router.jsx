import { createBrowserRouter } from 'react-router-dom'
import Dashboard from './Dashboard.jsx'
import Home from './Home.jsx'
import VerifyEmail from './VerifyEmail.jsx'
import Login from './Login.jsx' 
import Register from './Register.jsx'
import Menu from './Menu.jsx'
import BookingPage from './BookingPage.jsx'
import Testimonial from './Testimonial.jsx'
import Profile from './Profile.jsx'
import ContactPage from './ContactPage.jsx'
import BookingHistoryAndActiveBookings from './BookingHistoryAndActiveBookings.jsx'

const Router = createBrowserRouter([
    {
        path: '/',
        element: <Dashboard />,
        children: [
            {
                path: 'home',
                element: <Home />
            },
            {
                path: 'verify-email',
                element: <VerifyEmail />
            },
            {
                path: 'login',
                element: <Login/>
            },
            {
                path: 'register',
                element: <Register/>
            },
            {
                path: 'menu',
                element: <Menu/>
            },
            {
                path: 'reserve',
                element: <BookingPage/>
            },
            {
                path: 'testimonials',
                element: <Testimonial/>
            },
            {
                path: 'bookings',
                element: <BookingHistoryAndActiveBookings/>
            },
            {
                path: 'profile',
                element: <Profile/>
            },
            {
                path: 'contact-us',
                element: <ContactPage/>
            }
        ]
    }
])

export default Router
