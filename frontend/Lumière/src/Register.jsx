import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import api from "./config/api.js"

const Register = () => {
    const [username, setUsername] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const handleSubmit = (e) => {
        e.preventDefault()
        
        mutation.mutate({username, email, password})

    }
    const handleRegister = async ({username, email, password}) => {
        const response = await api.post('/users/register', {username, email, password})
        return response.data.data
    }
    const mutation = useMutation({
        mutationFn: handleRegister,
        
        onSuccess: () => {
            console.log('user registered successfully')
            
        },
        
        onError: (error) => {
            console.log(error)

        }
    })
  return (
    <>
        <form onSubmit={handleSubmit}  >
            <label htmlFor="username">Create Username: </label>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} required />
            <label htmlFor="email">Enter E-mail: </label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <label htmlFor="password">Create Password: </label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required min={8} />
            <button type="submit" disabled={mutation.isPending} >{mutation.isPending ? 'Registering...' : 'Register'}</button>
        </form>
        {mutation.isError && <p>Registration failed</p>}
        {mutation.isSuccess && <p>Registration successful</p>}

    </>
  )
}

export default Register
