import React from 'react'
import { Link } from '@tanstack/react-router'

// interface dataType {
//   message: string
//   status: string
// }
const Main = () => {
  const [email, setEmail] = React.useState('')
  // const [data, setData] = React.useState<dataType | null>(null)
  // const [err, setError] = React.useState<Error | null>(null)
  const [password, setPassword] = React.useState('')
  // const fetchUsers = async (url: string) => {
  //   try {
  //     const response = await fetch(url)
  //     if (!response.ok)
  //       throw new Error(`Http ERROR! Status: ${response.status}`)
  //     const json = await response.json()
  //     setData(json)
  //   } catch (error) {
  //     if (error instanceof Error) setError(error)
  //     else setError(new Error('Unknown error occurred'))
  //   }
  // }
  // useEffect(() => {
  //   fetchUsers('http://localhost:8000')
  // }, [])
  // useEffect(() => {
  //   console.log(data)
  // }, [data])
  // if (err) return <p>{err.message}</p>

  // if (data)
const navigate = (url: string) => {
	window.location.href = url
}

const oauth = async() =>{
	const response = await fetch('http://127.0.0.1:8000/request', { method: 'post' });
	const data = await response.json();
	navigate(data.url);
}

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

        <button className="gsi-material-button" onClick={() => oauth()}>
          <div className="gsi-material-button-state"></div>
          <div className="gsi-material-button-content-wrapper">
            <div className="gsi-material-button-icon">
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                xmlnsXlink="http://www.w3.org/1999/xlink"
                style={{ display: 'block' }}
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                ></path>
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                ></path>
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                ></path>
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                ></path>
                <path fill="none" d="M0 0h48v48H0z"></path>
              </svg>
            </div>
            <span style={{ display: 'none' }}>Sign in with Google</span>
          </div>
        </button>
      </main>
    </>
  )
}

export default Main
