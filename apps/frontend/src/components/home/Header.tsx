import { Link } from "@tanstack/react-router";

const Header = () => {
  return (
    <header className="grid grid-cols-3 items-center justify-items-center font-bold">
      <div className="col-2 px-12 py-3 mt-2 flex items-center gap-5 rounded-2xl drop-shadow-md bg-[#f6f4f4]">
        <img src="/takoLogo.png" alt="Tako Logo" width={70} height={70} />
        <h1 className="text-5xl bg-linear-to-b from-tako-100 to-tako-300 inline-block text-transparent bg-clip-text">
          tako
        </h1>
      </div>
      <div className="justify-self-end flex items-center gap-10 mr-5">
      <Link to="/login" className="text-tako-700 text-2xl">Login</Link>
      <Link to="/register" className="text-white text-2xl bg-tako-700 px-8 py-3 rounded-2xl">Sign Up</Link>
      </div>
    </header>
  );
};

export default Header;
