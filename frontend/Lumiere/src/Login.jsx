import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import api from "./config/api.js"

const Login = () => {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const handleSubmit = (e) => {
        e.preventDefault()
        
        mutation.mutate({ email, password})

    }
    const handleRegister = async ({ email, password}) => {
        try {
          const response = await api.post('/users/login', { email, password})
          return response.data
        } catch (error) {
          throw error.response.data
        }
    }
    const mutation = useMutation({
        mutationFn: handleRegister,
        
        onSuccess: (response) => {
            console.log(response.message)
            
        },
        
        onError: (error) => {
            console.log(error)

        }
    })
  return (
    <>
        <form onSubmit={handleSubmit}  >
            <label htmlFor="email">Enter E-mail: </label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <label htmlFor="password">Enter Password: </label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            <button type="submit" disabled={mutation.isPending} >{mutation.isPending ? 'Logging in...' : 'Login'}</button>
        </form>
        {mutation.isError && <p>{mutation.error?.message}</p>}
        {mutation.isSuccess && <p>{mutation.data?.message}</p>}

    </>
  )
}

export default Login
