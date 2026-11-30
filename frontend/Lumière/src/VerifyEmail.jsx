import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router-dom"
import api from "./config/api.js"
const VerifyEmail = () => {

   const [searchParams] = useSearchParams()

   const token = searchParams.get('token')

    const verifyEmail = async () => {
        const response = await api.post('/users/email-verify', {token})
        return response.data
    }

    const { isLoading, isError, data, error } = useQuery({
        queryKey: ['verifyEmail'],
        queryFn: verifyEmail
    })
  return (
    <>
      {isLoading && <p>Verifying your email...</p>}
        {isError && <p>Error verifying email: {error.message}</p>}
        {data && <p>{data.message}</p>}
    </>
  )
}

export default VerifyEmail
