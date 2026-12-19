const mongoose = require("mongoose");

// Run work in a MongoDB transaction: either every change is saved or
// none is. (Needs a replica set, which MongoDB Atlas always is.)
const inTransaction = async (work) => {
  const session = await mongoose.startSession();

  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

// An expected problem (e.g. not enough stock) that stops a transaction
// and should be shown to the user
class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = { inTransaction, RequestError };
