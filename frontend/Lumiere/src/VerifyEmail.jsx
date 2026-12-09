import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router-dom"
import api from "./config/api.js"

const VerifyEmail = () => {
  const [searchParams] = useSearchParams()
  const token = searchParams.get("token")

  const { isLoading, isError, data, error } = useQuery({
    queryKey: ["verifyEmail", token],   // each token gets its own cache entry
    queryFn: async () => {
      const response = await api.post("/users/email-verify", { token })
      return response.data
    },
    enabled: !!token,                   // don't call without a token
    retry: false,
    staleTime: Infinity,                // success is never refetched
    refetchOnWindowFocus: false,        // also stops refetching after an error
    refetchOnReconnect: false,
  })

  if (!token) return <p>Invalid verification link.</p>
  if (isLoading) return <p>Verifying your email...</p>
  if (isError) return <p>{error.response?.data?.message || "Could not verify your email."}</p>
  return <p>{data?.message}</p>
}

export default VerifyEmail