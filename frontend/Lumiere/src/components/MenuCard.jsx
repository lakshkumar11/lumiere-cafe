
const MenuCard = ({ dishName, dishDescription, dishPrice, dishImage, dishAlt }) => {
  return (
    <>
      <article>
        <figure>
            <img src={dishImage} alt={dishAlt} />
        </figure>
        <div>
            <h2>{dishName}</h2>
            <p>{dishDescription}</p>
            <p>{dishPrice}</p>
        </div>
      </article>
    </>
  )
}

export default MenuCard
