import Navbar from "./Navbar.jsx"
import { Outlet } from "react-router-dom"


const Dashboard = () => {
  return (
    <>
      <Navbar/>
      <div className="lumi-content"><Outlet/></div>
    </>
  )
}

export default Dashboard
