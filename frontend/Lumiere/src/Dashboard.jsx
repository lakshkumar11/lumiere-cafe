import Navbar from "./Navbar.jsx"
import { Outlet } from "react-router-dom"


const Dashboard = () => {
  return (
    <>
      <Navbar/>
      <Outlet/>
    </>
  )
}

export default Dashboard
