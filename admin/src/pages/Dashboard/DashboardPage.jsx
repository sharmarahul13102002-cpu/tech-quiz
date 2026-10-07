import React from "react";
import Navbar from "../../components/Navbar/Navbar";
import Dashboard from "../../components/Dashboard/Dashboard";

const DashboardPage = () => {
  return (
    <div 
      className="min-h-screen w-screen relative flex flex-col overflow-x-hidden"
      style={{
        backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0.65)), url('/BT1.webp')`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed'
      }}
    >
      <Navbar />
      <div className="flex-grow flex items-center justify-center relative z-10 p-4">
        <Dashboard />
      </div>
    </div>
  );
};

export default DashboardPage;