const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const code = fs.readFileSync(path.join(__dirname, '../controllers/reviewController.js'), 'utf8');
const bookId = 'a'.repeat(24), owner = 'b'.repeat(24), other = 'c'.repeat(24), id = 'd'.repeat(24);
function setup({ duplicate = false, missing = false, role = 'customer', bookExists = true } = {}) {
  const record = { _id: id, userId: owner, bookId, rating: 3, comment: 'Good',
    async save() { this.saved = true; }, async deleteOne() { this.deleted = true; },
    async populate() { return this; } };
  let created;
  const models = {
    mongoose: { isObjectIdOrHexString: x => typeof x === 'string' && /^[a-f0-9]{24}$/.test(x) },
    '../models/UserModel': { findById: () => ({ select: async () => ({ role }) }) },
    '../models/BookModel': { exists: async () => bookExists },
    '../models/ReviewModel': { exists: async () => duplicate,
      create: async data => { created = data; return { ...data, async populate() {} }; },
      find: () => ({ populate: () => ({ sort: async () => [record] }) }),
      findById: () => Object.assign(Promise.resolve(missing ? null : record), {
        populate: async () => missing ? null : record }) }
  };
  const mod = { exports: {} };
  vm.runInNewContext(code, { module: mod, require: key => models[key], console });
  const res = { statusCode: 200, status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } };
  const req = { user: { id: owner }, body: { bookId, rating: 5, comment: 'Great', userId: other }, params: { id, bookId } };
  return { controller: mod.exports, req, res, record, created: () => created };
}
test('create review takes ownership from JWT, not the request body', async () => {
  const s = setup(); await s.controller.createReview(s.req, s.res);
  assert.equal(s.res.statusCode, 201); assert.equal(s.created().userId, owner);
});
for (const rating of [0, 6, 2.5, '5']) {
  test('reject invalid rating ' + JSON.stringify(rating), async () => {
    const s = setup(); s.req.body.rating = rating; await s.controller.createReview(s.req, s.res);
    assert.equal(s.res.statusCode, 400); assert.equal(s.created(), undefined);
  });
}
test('reject duplicate review', async () => { const s = setup({duplicate:true}); await s.controller.createReview(s.req,s.res); assert.equal(s.res.statusCode,409); });
test('reject non-customer', async () => { const s = setup({role:'admin'}); await s.controller.createReview(s.req,s.res); assert.equal(s.res.statusCode,403); });
test('reject missing book', async () => { const s = setup({bookExists:false}); await s.controller.createReview(s.req,s.res); assert.equal(s.res.statusCode,404); });
test('reject blank comment', async () => { const s = setup(); s.req.body.comment='  '; await s.controller.createReview(s.req,s.res); assert.equal(s.res.statusCode,400); });
test('list reviews and average', async () => { const s=setup(); await s.controller.getReviews(s.req,s.res); assert.equal(s.res.body.count,1); assert.equal(s.res.body.averageRating,3); });
test('get review by id', async () => { const s=setup(); await s.controller.getReviewById(s.req,s.res); assert.equal(s.res.body.review._id,id); });
test('owner edits only allowed fields', async () => { const s=setup(); await s.controller.updateReview(s.req,s.res); assert.equal(s.record.saved,true); assert.equal(s.record.rating,5); assert.equal(s.record.userId,owner); });
test('another user cannot edit', async () => { const s=setup(); s.req.user.id=other; await s.controller.updateReview(s.req,s.res); assert.equal(s.res.statusCode,403); assert.equal(s.record.saved,undefined); });
test('another user cannot delete', async () => { const s=setup(); s.req.user.id=other; await s.controller.deleteReview(s.req,s.res); assert.equal(s.res.statusCode,403); assert.equal(s.record.deleted,undefined); });
test('owner can delete', async () => { const s=setup(); await s.controller.deleteReview(s.req,s.res); assert.equal(s.record.deleted,true); });
test('invalid review id returns 400', async () => { const s=setup(); s.req.params.id='bad'; await s.controller.getReviewById(s.req,s.res); assert.equal(s.res.statusCode,400); });
test('missing review returns 404', async () => { const s=setup({missing:true}); await s.controller.getReviewById(s.req,s.res); assert.equal(s.res.statusCode,404); });
