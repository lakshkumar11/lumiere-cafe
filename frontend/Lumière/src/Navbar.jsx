import { NavLink } from "react-router-dom"

const Navbar = () => {
  return (
    <>
      <li><NavLink to='/home' >HOME</NavLink></li>
        <li><NavLink to='/login' >LOGIN</NavLink></li>
        <li><NavLink to='/register' >REGISTER</NavLink></li>
        <li><NavLink to='/Menu' >Menu</NavLink></li>
        <li><NavLink to='/reserve' >Reserve-a-Table</NavLink></li>
        <li><NavLink to='/testimonials' >Testimonials</NavLink></li>
        <li><NavLink to='/contact-us' >Contact Us</NavLink></li>
        <li><NavLink to='/profile' >Profile</NavLink></li>
        <li><NavLink to='/bookings' >Your Bookings</NavLink></li>
    </>
  )
}

export default Navbar
