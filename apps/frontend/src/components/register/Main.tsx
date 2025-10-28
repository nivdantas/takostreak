import React from 'react'
import { Link } from '@tanstack/react-router'

const Main = () => {
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  return (
    <main className="grid grid-cols-1 max-w-lg m-auto justify-items-center">
      <img src="/takoLogo.png" alt="Tako Logo" className="size-50 mt-20"></img>
      <h1 className="text-center text-4xl mt-5 mb-10">Sign Up</h1>
      <form>
        {/* Implement input validation (border-tako-500; bg-tako-100 when invalid) */}
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          placeholder="Email adress"
          className="w-lg h-20 bg-neutral-100 text-neutral-600 placeholder-text-neutral-200 border-neutral-200 border rounded-2xl text-xl pl-4 focus:bg-neutral-200 focus:outline-neutral-300 focus:outline-2 mb-5"
        />
        {/* Implement input validation (border-tako-500; bg-tako-100 when invalid) */}
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          placeholder="Password"
          className="w-lg h-20 bg-neutral-100 text-neutral-600 placeholder-text-neutral-200 border-neutral-200 border rounded-2xl text-xl pl-4 focus:bg-neutral-200 focus:outline-neutral-300 focus:outline-2 mb-10"
        />
        <button
          type="submit"
          className="w-lg h-20 bg-tako-200 text-white rounded-2xl text-3xl text-center font-medium"
        >
          Sign up
        </button>
      </form>
      <h2 className="text-2xl mt-10">Already have a Tako account?</h2>
      <Link
        to="/login"
        className="w-lg py-6 mt-3 font-medium bg-white border rounded-2xl border-neutral-200 text-2xl text-center"
      >
        Login
      </Link>
    </main>
  )
}

export default Main
