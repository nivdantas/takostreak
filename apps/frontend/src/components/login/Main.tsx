import React, { useEffect } from 'react'
import { Link } from '@tanstack/react-router'

interface dataType {
  message: string
  status: string
}
const Main = () => {
  const [email, setEmail] = React.useState('')
  const [data, setData] = React.useState<dataType | null>(null)
  const [err, setError] = React.useState<Error | null>(null)
  const [password, setPassword] = React.useState('')
  const fetchUsers = async (url: string) => {
    try {
      const response = await fetch(url)
      if (!response.ok)
        throw new Error(`Http ERROR! Status: ${response.status}`)
      const json = await response.json()
      setData(json)
    } catch (error) {
      if (error instanceof Error) setError(error)
      else setError(new Error('Unknown error occurred'))
    }
  }
  useEffect(() => {
    fetchUsers('http://localhost:8000')
  }, [])
  useEffect(() => {
    console.log(data)
  }, [data])
  if (err) return <p>{err.message}</p>

  if (data)
    return (
      <>
        <main className="grid grid-cols-1 max-w-lg m-auto justify-items-center">
          <img
            src="/takoLogo.png"
            alt="Tako Logo"
            className="size-50 mt-20"
          ></img>
          <h1 className="text-center text-4xl mt-5 mb-10">Sign In</h1>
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
              Sign in
            </button>
          </form>
          <a className="text-xl text-neutral-400 text-center mt-5">
            Forgot your password?
          </a>
          <h2 className="text-2xl mt-10">Don't have a Tako account?</h2>
          <Link
            to="/register"
            className="w-lg py-6 mt-3 font-medium bg-white border rounded-2xl border-neutral-200 text-2xl text-center"
          >
            Create new account
          </Link>
        </main>
        <p>{data.message}</p>
      </>
    )
}

export default Main
