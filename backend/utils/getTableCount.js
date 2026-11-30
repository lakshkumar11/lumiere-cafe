import Cafe from '../models/cafe.model.js';

// ✅ Added session to the parameters (defaulting to null so it's optional)
const getTableCount = async (cafeId, tableFor, session = null) => {
  
  // ✅ Removed 'await'. We are just building the Query object here.
  const query = Cafe.findOne({ 
    _id: cafeId, 
    'tables.tableFor': tableFor 
  })
  .select({ 'tables.$': 1 }); 

  // ✅ Now we attach the session to the Query object
  if (session) {
    query.session(session);
  }

  // ✅ NOW we execute the query to the database
  const cafe = await query;

  if (!cafe || !cafe.tables || cafe.tables.length === 0) {
    return 0; 
  }
  const matchedTable = cafe.tables[0]
  return {
    count: matchedTable.numberOfTables,
    price: matchedTable.tablePrice
  }
  
};

export default getTableCount;
