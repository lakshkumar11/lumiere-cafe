
import fetchMenu from "../api/fetchMenu.js";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

const MenuPage = () => {
  const { branchId } = useParams();

  const {
    data: menuItems = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["menu", branchId],
    queryFn: ({ signal }) => fetchMenu(branchId, signal),
    enabled: Boolean(branchId),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return <p role="status">Loading menu...</p>;
  }

  if (isError) {
    return (
      <section>
        <h2>Unable to load menu</h2>
        <p role="alert">{error.message}</p>
        <button onClick={() => refetch()}>
          Try Again
        </button>
      </section>
    );
  }

  return (
    <main>
      <section aria-labelledby="menu-heading">
        <h1 id="menu-heading">
          Menu for Branch {branchId}
        </h1>

        {menuItems.length === 0 ? (
          <p>No menu items available.</p>
        ) : (
          <ul>
            {menuItems.map((item) => (
              <li key={item.id}>
                {item.name} — ₹{item.price}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
};

export default MenuPage;
