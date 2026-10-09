import React, { useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import Navbar from "../../components/Navbar/Navbar";
import Sidebar from "../../components/Sidebar/Sidebar";
import WelcomeHero from "../../components/WelcomeHero/WelcomeHero";
import PostLoginLoader from "../../components/WelcomeHero/PostLoginLoader";

// Screen 1 = Navbar + welcome banner.
// After sign-in, a small green loader shows on top of this same screen for 2 seconds,
// then the next screen (Sidebar = details form / test) opens.
const Home = () => {
  const { isSignedIn, isLoaded } = useAuth();
  const [loaderDone, setLoaderDone] = useState(false);

  // if the person signs out, next sign-in shows the loader again
  useEffect(() => {
    if (isLoaded && !isSignedIn) setLoaderDone(false);
  }, [isSignedIn, isLoaded]);

  // signed in and loader finished -> next screen
  if (isSignedIn && loaderDone) {
    return (
      <div>
        <Navbar />
        <Sidebar />
      </div>
    );
  }

  // signed out, or signed in and loader still running -> welcome screen
  return (
    <div>
      <Navbar />
      <WelcomeHero signInHint={isLoaded && !isSignedIn}>
        {isSignedIn && <PostLoginLoader onDone={() => setLoaderDone(true)} />}
      </WelcomeHero>
    </div>
  );
};

export default Home;
