import React from "react"; 
import { Link, useLocation } from "react-router-dom"; 
import { Home, List } from "lucide-react"; 
 
import { 
  UserButton, 
  Show, 
  SignInButton, 
} from "@clerk/react"; 
 
export default function Navbar() { 
  const location = useLocation(); 
 
  return ( 
    <nav className="w-full bg-white border-b border-gray-200 shadow-sm"> 
       
      <div className="max-w-7xl mx-auto px-6 py-4"> 
         
        <div className="flex items-center justify-between"> 
 
          {/* ================= LEFT SIDE ================= */} 
          <div className="flex items-center gap-4"> 
 
            {/* BHANZU LOGO */} 
            <Link to="/dashboard"> 
              <img 
                src="/bhanzu_logo.jpg" 
                alt="Bhanzu Logo" 
                className="w-16 h-16 object-contain" 
              /> 
            </Link> 
 
            {/* TITLE */} 
            <Link 
              to="/dashboard" 
              className="flex flex-col no-underline" 
            > 
              <span className="text-2xl font-bold text-blue-600"> 
                Speed Math Admin 
              </span> 
 
              <span className="text-sm text-gray-500"> 
                Learning Platform 
              </span> 
            </Link> 
 
          </div> 
 
 
          {/* ================= CENTER ================= */} 
          <div className="flex items-center gap-4"> 
 
            {/* DASHBOARD */} 
            <Link 
              to="/dashboard" 
              className={`flex items-center gap-2 px-6 py-3 rounded-xl 
                font-semibold transition-all duration-200 
                ${ 
                  location.pathname === "/dashboard" 
                    ? "bg-blue-600 text-white shadow-md" 
                    : "bg-white text-blue-600 border border-blue-200 hover:bg-blue-50" 
                }`} 
            > 
              <Home size={21} /> 
 
              <span> 
                Dashboard 
              </span> 
            </Link> 
 
 
            {/* LIST QUIZ */} 
            <Link 
              to="/list" 
              className={`flex items-center gap-2 px-6 py-3 rounded-xl 
                font-semibold transition-all duration-200 
                ${ 
                  location.pathname === "/list" 
                    ? "bg-blue-600 text-white shadow-md" 
                    : "bg-white text-blue-600 border border-blue-200 hover:bg-blue-50" 
                }`} 
            > 
              <List size={21} /> 
 
              <span> 
                List Quiz 
              </span> 
            </Link> 
 
          </div> 
 
 
          {/* ================= RIGHT SIDE ================= */} 
          <div className="flex items-center justify-end min-w-[130px]"> 
 
            {/* SIGNED OUT */} 
            <Show when="signed-out"> 
 
              <SignInButton mode="modal"> 
 
                <button 
                  className="px-6 py-3 rounded-xl 
                    bg-blue-600 text-white 
                    font-semibold 
                    shadow-md 
                    hover:bg-blue-700 
                    transition-all duration-200" 
                > 
                  Sign In 
                </button> 
 
              </SignInButton> 
 
            </Show> 
 
 
            {/* SIGNED IN */} 
            <Show when="signed-in"> 
 
              <UserButton 
                appearance={{ 
                  elements: { 
                    avatarBox: "w-10 h-10", 
                  }, 
                }} 
              /> 
 
            </Show> 
 
          </div> 
 
        </div> 
 
      </div> 
 
    </nav> 
  ); 
} // issey update karke dono htado permanentely aur beech mein jo " SPEED MATH" H USSEY "SPEED MATH TEST SCREEN"