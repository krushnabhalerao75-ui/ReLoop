import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  apiJson,
  FAKE_EXE_AS_PNG_DATA_URL,
  startTestServer,
  type TestServerContext,
  VALID_PNG_DATA_URL,
} from '../fixtures/helpers.ts';

describe('ReLoop Production Backend API Integration', () => {
  let ctx: TestServerContext;
  let adminToken = '';
  let sellerToken = '';
  let sellerId = '';
  let buyer1Token = '';
  let buyer2Token = '';
  let verificationId = '';
  let approvedListingId = '';
  let req1Id = '';
  let req2Id = '';
  let handoverId = '';

  before(async () => {
    ctx = await startTestServer();
  });

  after(async () => {
    await ctx.close();
  });

  it('serves health & config and ignores client-supplied tenant headers', async () => {
    const health = await apiJson<{ status: string; tenantId: string; dbDriver: string }>(
      ctx.baseUrl,
      '/api/health',
      { headers: { 'x-tenant-id': 'spoofed-college' } }
    );
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.equal(health.data.tenantId, 'met-iom');
    assert.equal(health.data.dbDriver, 'json');

    const cfg = await apiJson<{ institute: { id: string }; categories: unknown[] }>(
      ctx.baseUrl,
      '/api/config'
    );
    assert.equal(cfg.status, 200);
    assert.equal(cfg.data.institute.id, 'met-iom');
    assert.ok(cfg.data.categories.length >= 4);
  });

  it('registers students, rejects duplicates, logs out and revokes tokens', async () => {
    // Invalid registration returns 400 with fieldErrors
    const badReg = await apiJson<{ error: string; fieldErrors: Record<string, string> }>(
      ctx.baseUrl,
      '/api/auth/register',
      {
        method: 'POST',
        body: { fullName: 'A', enrolmentNumber: 'bad', email: 'not-email', password: '123' },
      }
    );
    assert.equal(badReg.status, 400);
    assert.ok(badReg.data.fieldErrors?.email);
    assert.ok(badReg.data.fieldErrors?.password);

    // Valid student 1 (seller)
    const reg1 = await apiJson<{ token: string; user: { id: string; verificationStatus: string } }>(
      ctx.baseUrl,
      '/api/auth/register',
      {
        method: 'POST',
        body: {
          fullName: 'Aditi Kulkarni',
          enrolmentNumber: 'MET-2026-MBA-9001',
          email: 'aditi.k@met.edu',
          programBatch: 'MBA Batch 2026–2028',
          password: 'StrongPassword#1',
        },
      }
    );
    assert.equal(reg1.status, 201);
    assert.equal(reg1.data.user.verificationStatus, 'Unsubmitted');
    sellerToken = reg1.data.token;
    sellerId = reg1.data.user.id;

    // Duplicate email rejected with 409
    const dup = await apiJson(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Aditi Clone',
        enrolmentNumber: 'MET-2026-MBA-9999',
        email: 'aditi.k@met.edu',
        password: 'StrongPassword#1',
      },
    });
    assert.equal(dup.status, 409);

    // Logout revokes token
    const logoutRes = await apiJson(ctx.baseUrl, '/api/auth/logout', {
      method: 'POST',
      token: sellerToken,
    });
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await apiJson<{ authenticated: boolean }>(ctx.baseUrl, '/api/auth/me', {
      token: sellerToken,
    });
    assert.equal(meAfterLogout.status, 200);
    assert.equal(meAfterLogout.data.authenticated, false);

    // Re-login succeeds
    const loginRes = await apiJson<{ token: string }>(ctx.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'aditi.k@met.edu', password: 'StrongPassword#1' },
    });
    assert.equal(loginRes.status, 200);
    sellerToken = loginRes.data.token;
  });

  it('blocks unverified students from posting listings and enforces private ID evidence controls', async () => {
    const deniedListing = await apiJson(ctx.baseUrl, '/api/listings', {
      method: 'POST',
      token: sellerToken,
      body: {
        format: 'single',
        type: 'Sell',
        title: 'Should Fail Unverified',
        description: 'Unverified user must be blocked by server middleware.',
        category: 'Study Gear',
        condition: 'Good',
        handoverSpot: 'MET Canteen',
        priceInr: 200,
        images: ['/api/uploads/missing.png'],
      },
    });
    assert.equal(deniedListing.status, 403);

    // Disguised executable ID card rejected
    const badId = await apiJson(ctx.baseUrl, '/api/verification/submit', {
      method: 'POST',
      token: sellerToken,
      body: { idCardImage: FAKE_EXE_AS_PNG_DATA_URL },
    });
    assert.equal(badId.status, 400);

    // Valid PNG ID card accepted
    const goodId = await apiJson<{
      user: { verificationStatus: string };
      submission: { id: string; status: string };
    }>(ctx.baseUrl, '/api/verification/submit', {
      method: 'POST',
      token: sellerToken,
      body: { idCardImage: VALID_PNG_DATA_URL },
    });
    assert.equal(goodId.status, 201);
    assert.equal(goodId.data.user.verificationStatus, 'Pending');
    verificationId = goodId.data.submission.id;

    // Public cannot inspect admin evidence endpoint
    const pubEvidence = await fetch(`${ctx.baseUrl}/api/admin/verifications/${verificationId}/evidence`);
    assert.equal(pubEvidence.status, 401);

    // Submitting student can inspect own evidence with no-store header
    const ownEvidence = await fetch(`${ctx.baseUrl}/api/verification/my-evidence`, {
      headers: { Authorization: `Bearer ${sellerToken}` },
    });
    assert.equal(ownEvidence.status, 200);
    assert.equal(ownEvidence.headers.get('cache-control'), 'private, no-store');
  });

  it('supports admin claim, signed evidence access, student verification, and authoritative blocking', async () => {
    const claim = await apiJson<{ token: string }>(ctx.baseUrl, '/api/auth/admin/claim', {
      method: 'POST',
      body: { password: 'AdminSecurePassword#1' },
    });
    assert.equal(claim.status, 201);
    adminToken = claim.data.token;

    // Second claim fails with 409
    const claim2 = await apiJson(ctx.baseUrl, '/api/auth/admin/claim', {
      method: 'POST',
      body: { password: 'AdminSecurePassword#2' },
    });
    assert.equal(claim2.status, 409);

    // Issue short-lived signed evidence link and fetch via ?sig=
    const linkRes = await apiJson<{ url: string }>(
      ctx.baseUrl,
      `/api/admin/verifications/${verificationId}/evidence-link`,
      { method: 'POST', token: adminToken }
    );
    assert.equal(linkRes.status, 200);
    const sigFetch = await fetch(`${ctx.baseUrl}${linkRes.data.url}`);
    assert.equal(sigFetch.status, 200);

    // Approve seller verification
    const approveRes = await apiJson<{ user: { verificationStatus: string } }>(
      ctx.baseUrl,
      `/api/admin/verifications/${verificationId}/decision`,
      {
        method: 'POST',
        token: adminToken,
        body: { decision: 'Verified', reason: 'Enrolment matched campus roster.' },
      }
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.user.verificationStatus, 'Verified');

    // Outbox notification delivered to seller
    const dash = await apiJson<{ notifications: Array<{ title: string }> }>(
      ctx.baseUrl,
      '/api/dashboard',
      { token: sellerToken }
    );
    assert.equal(dash.status, 200);
    assert.ok(dash.data.notifications.some((n) => n.title === 'Student ID Verified'));

    // Blocking a verified student immediately revokes listing privileges
    const blockRes = await apiJson(ctx.baseUrl, `/api/admin/students/${sellerId}/block`, {
      method: 'POST',
      token: adminToken,
      body: { isBlocked: true, reason: 'Temporary policy review.' },
    });
    assert.equal(blockRes.status, 200);

    const blockedUpload = await apiJson(ctx.baseUrl, '/api/uploads/listing-image', {
      method: 'POST',
      token: sellerToken,
      body: { image: VALID_PNG_DATA_URL },
    });
    assert.equal(blockedUpload.status, 403);

    // Unblock seller
    const unblockRes = await apiJson(ctx.baseUrl, `/api/admin/students/${sellerId}/block`, {
      method: 'POST',
      token: adminToken,
      body: { isBlocked: false, reason: 'Policy review cleared.' },
    });
    assert.equal(unblockRes.status, 200);
  });

  it('enforces listing/bundle moderation gate, bundle bounds, and edit resubmission policy', async () => {
    const uploadRes = await apiJson<{ url: string }>(ctx.baseUrl, '/api/uploads/listing-image', {
      method: 'POST',
      token: sellerToken,
      body: { image: VALID_PNG_DATA_URL },
    });
    assert.equal(uploadRes.status, 201);
    const uploadedUrl = uploadRes.data.url;

    // Bundle with < 2 items rejected
    const badBundle = await apiJson(ctx.baseUrl, '/api/listings', {
      method: 'POST',
      token: sellerToken,
      body: {
        format: 'bundle',
        type: 'Sell',
        title: 'Invalid Single-Item Bundle',
        description: 'Must fail because bundle requires 2-20 items.',
        category: 'Study Gear',
        condition: 'Good',
        handoverSpot: 'MET Canteen',
        priceInr: 500,
        bundleItems: ['Only One Item'],
        images: [uploadedUrl],
      },
    });
    assert.equal(badBundle.status, 400);

    // Create valid listing -> starts Pending and is invisible in public discovery
    const created = await apiJson<{ listing: { id: string; moderationStatus: string } }>(
      ctx.baseUrl,
      '/api/listings',
      {
        method: 'POST',
        token: sellerToken,
        body: {
          format: 'single',
          type: 'Sell',
          title: 'Financial Accounting Textbook 2026',
          description: 'Clean hardcover edition used for Sem 1, zero missing pages.',
          category: 'Textbooks & Notes',
          condition: 'Like New',
          handoverSpot: 'Library Foyer',
          priceInr: 400,
          isClearance: true,
          images: [uploadedUrl],
        },
      }
    );
    assert.equal(created.status, 201);
    assert.equal(created.data.listing.moderationStatus, 'Pending');
    approvedListingId = created.data.listing.id;

    // Public detail returns 404 while Pending
    const pubDetailBefore = await apiJson(ctx.baseUrl, `/api/listings/${approvedListingId}`);
    assert.equal(pubDetailBefore.status, 404);

    // Admin approves -> becomes visible in browse & detail
    const modApprove = await apiJson(
      ctx.baseUrl,
      `/api/admin/listings/${approvedListingId}/decision`,
      {
        method: 'POST',
        token: adminToken,
        body: { decision: 'Approved', reason: 'Verified textbook photo and price.' },
      }
    );
    assert.equal(modApprove.status, 200);

    const browseRes = await apiJson<{ items: Array<{ id: string }> }>(
      ctx.baseUrl,
      '/api/listings?q=Financial+Accounting+Textbook+2026&clearance=true'
    );
    assert.equal(browseRes.status, 200);
    assert.ok(browseRes.data.items.some((i) => i.id === approvedListingId));

    // Owner edit returns listing to Pending Moderation
    const editRes = await apiJson<{ listing: { moderationStatus: string } }>(
      ctx.baseUrl,
      `/api/listings/${approvedListingId}`,
      {
        method: 'PATCH',
        token: sellerToken,
        body: { priceInr: 380 },
      }
    );
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.listing.moderationStatus, 'Pending');

    const pubDetailAfterEdit = await apiJson(ctx.baseUrl, `/api/listings/${approvedListingId}`);
    assert.equal(pubDetailAfterEdit.status, 404);

    // Re-approve for request/handover tests
    await apiJson(ctx.baseUrl, `/api/admin/listings/${approvedListingId}/decision`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'Approved', reason: 'Price update approved.' },
    });
  });

  it('enforces self-request prevention, idempotent retries, and atomic concurrent one-buyer acceptance', async () => {
    // Self-request rejected
    const selfReq = await apiJson(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: sellerToken,
      body: { listingId: approvedListingId, handoverSlot: 'Tomorrow 2 PM', note: 'Self' },
    });
    assert.equal(selfReq.status, 400);

    // Register & verify two buyers
    const registerAndVerify = async (name: string, enr: string, email: string) => {
      const r = await apiJson<{ token: string }>(ctx.baseUrl, '/api/auth/register', {
        method: 'POST',
        body: {
          fullName: name,
          enrolmentNumber: enr,
          email,
          password: 'BuyerPassword#1',
        },
      });
      const v = await apiJson<{ submission: { id: string } }>(
        ctx.baseUrl,
        '/api/verification/submit',
        { method: 'POST', token: r.data.token, body: { idCardImage: VALID_PNG_DATA_URL } }
      );
      await apiJson(ctx.baseUrl, `/api/admin/verifications/${v.data.submission.id}/decision`, {
        method: 'POST',
        token: adminToken,
        body: { decision: 'Verified', reason: 'Verified buyer.' },
      });
      return r.data.token;
    };

    buyer1Token = await registerAndVerify('Buyer One', 'MET-2026-MBA-9002', 'buyer1@met.edu');
    buyer2Token = await registerAndVerify('Buyer Two', 'MET-2026-MBA-9003', 'buyer2@met.edu');

    // Idempotent request creation
    const idemKey = 'req-idem-key-001';
    const r1 = await apiJson<{ request: { id: string } }>(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer1Token,
      headers: { 'Idempotency-Key': idemKey },
      body: { listingId: approvedListingId, handoverSlot: 'Today 4:00 PM', note: 'Need urgently' },
    });
    const r1Retry = await apiJson<{ request: { id: string } }>(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer1Token,
      headers: { 'Idempotency-Key': idemKey },
      body: { listingId: approvedListingId, handoverSlot: 'Today 4:00 PM', note: 'Need urgently' },
    });
    assert.equal(r1.status, 201);
    assert.equal(r1Retry.status, 201);
    assert.equal(r1.data.request.id, r1Retry.data.request.id);
    req1Id = r1.data.request.id;

    // Duplicate active request without idempotency key returns 409
    const dupReq = await apiJson(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer1Token,
      body: { listingId: approvedListingId, handoverSlot: 'Today 5:00 PM' },
    });
    assert.equal(dupReq.status, 409);

    const r2 = await apiJson<{ request: { id: string } }>(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer2Token,
      body: { listingId: approvedListingId, handoverSlot: 'Tomorrow 1:00 PM' },
    });
    assert.equal(r2.status, 201);
    req2Id = r2.data.request.id;

    // Concurrent acceptance race: exactly one 200 winner, one 409 conflict
    const [accA, accB] = await Promise.all([
      apiJson<{ handover: { id: string }; closedCount: number }>(
        ctx.baseUrl,
        `/api/requests/${req1Id}/accept`,
        { method: 'POST', token: sellerToken }
      ),
      apiJson<{ handover: { id: string }; closedCount: number }>(
        ctx.baseUrl,
        `/api/requests/${req2Id}/accept`,
        { method: 'POST', token: sellerToken }
      ),
    ]);

    const statuses = [accA.status, accB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
    const winner = accA.status === 200 ? accA : accB;
    handoverId = winner.data.handover.id;
    assert.equal(winner.data.closedCount, 1);
  });

  it('requires dual handover confirmation before unlocking reviews and reconciles admin metrics', async () => {
    const winnerToken = buyer1Token;
    const checkWinner = await apiJson<{ handovers: Array<{ id: string }> }>(
      ctx.baseUrl,
      '/api/dashboard',
      { token: buyer1Token }
    );
    const activeBuyerToken = checkWinner.data.handovers.some((h) => h.id === handoverId)
      ? winnerToken
      : buyer2Token;

    // Review before completion rejected (403)
    const earlyReview = await apiJson(ctx.baseUrl, '/api/reviews', {
      method: 'POST',
      token: activeBuyerToken,
      body: { handoverId, rating: 5, comment: 'Too early!' },
    });
    assert.equal(earlyReview.status, 403);

    // Buyer confirms -> AwaitingSeller
    const buyerConfirm = await apiJson<{ handover: { status: string } }>(
      ctx.baseUrl,
      `/api/handovers/${handoverId}/confirm`,
      { method: 'POST', token: activeBuyerToken }
    );
    assert.equal(buyerConfirm.status, 200);
    assert.equal(buyerConfirm.data.handover.status, 'AwaitingSeller');

    // Review still rejected after single confirmation
    const midReview = await apiJson(ctx.baseUrl, '/api/reviews', {
      method: 'POST',
      token: activeBuyerToken,
      body: { handoverId, rating: 5, comment: 'Still waiting on seller.' },
    });
    assert.equal(midReview.status, 403);

    // Seller confirms -> Completed
    const sellerConfirm = await apiJson<{ handover: { status: string } }>(
      ctx.baseUrl,
      `/api/handovers/${handoverId}/confirm`,
      { method: 'POST', token: sellerToken }
    );
    assert.equal(sellerConfirm.status, 200);
    assert.equal(sellerConfirm.data.handover.status, 'Completed');

    // Review succeeds after dual confirmation
    const rev = await apiJson<{ review: { id: string } }>(ctx.baseUrl, '/api/reviews', {
      method: 'POST',
      token: activeBuyerToken,
      body: { handoverId, rating: 5, comment: 'Smooth campus handover at Library Foyer.' },
    });
    assert.equal(rev.status, 201);

    // Duplicate review rejected
    const dupRev = await apiJson(ctx.baseUrl, '/api/reviews', {
      method: 'POST',
      token: activeBuyerToken,
      body: { handoverId, rating: 5, comment: 'Duplicate.' },
    });
    assert.equal(dupRev.status, 409);

    // Admin overview with includeDemo=false reconciles strictly to non-demo persisted records
    const overview = await apiJson<{
      stats: {
        includeDemo: boolean;
        totalVerifiedStudents: number;
        dualConfirmedHandovers: number;
        totalRequests: number;
      };
    }>(ctx.baseUrl, '/api/admin/overview?includeDemo=false', { token: adminToken });
    assert.equal(overview.status, 200);
    assert.equal(overview.data.stats.includeDemo, false);
    assert.equal(overview.data.stats.totalVerifiedStudents, 3);
    assert.equal(overview.data.stats.dualConfirmedHandovers, 1);
    assert.equal(overview.data.stats.totalRequests, 2);
  });

  it('supports profile updates, public seller privacy, favorites, bundles, exchange, cancel/reject, handover outcomes, and admin moderation', async () => {
    // 1. Profile update ignores restricted fields and updates allowed fields
    const profRes = await apiJson<{
      user: { preferredSpot: string; bio: string; role: string; isBlocked: boolean };
    }>(ctx.baseUrl, '/api/profile', {
      method: 'PATCH',
      token: sellerToken,
      body: {
        preferredSpot: 'Main Atrium',
        bio: 'Final-year MBA Finance peer.',
        role: 'admin',
        isBlocked: true,
      },
    });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.data.user.preferredSpot, 'Main Atrium');
    assert.equal(profRes.data.user.bio, 'Final-year MBA Finance peer.');
    assert.equal(profRes.data.user.role, 'student');
    assert.equal(profRes.data.user.isBlocked, false);

    // 2. Public seller profile never exposes email or enrolmentNumber
    const sellerPub = await apiJson<{
      seller: Record<string, unknown>;
      reviews: Array<{ id: string }>;
    }>(ctx.baseUrl, `/api/sellers/${sellerId}`);
    assert.equal(sellerPub.status, 200);
    assert.equal(sellerPub.data.seller.email, undefined);
    assert.equal(sellerPub.data.seller.enrolmentNumber, undefined);
    assert.equal(sellerPub.data.reviews.length, 1);

    // 3. Admin hides the review -> seller reviews list drops to 0 without deleting audit history
    const reviewId = sellerPub.data.reviews[0].id;
    const hideRev = await apiJson<{ review: { isHidden: boolean } }>(
      ctx.baseUrl,
      `/api/admin/reviews/${reviewId}/moderate`,
      {
        method: 'POST',
        token: adminToken,
        body: { isHidden: true, reason: 'Moderated during integration verification.' },
      }
    );
    assert.equal(hideRev.status, 200);
    assert.equal(hideRev.data.review.isHidden, true);

    const sellerPubAfterHide = await apiJson<{ reviews: unknown[] }>(
      ctx.baseUrl,
      `/api/sellers/${sellerId}`
    );
    assert.equal(sellerPubAfterHide.data.reviews.length, 0);

    // 4. Create approved bundle & exchange listing, test favorites & exchange validation
    const uploadRes = await apiJson<{ url: string }>(ctx.baseUrl, '/api/uploads/listing-image', {
      method: 'POST',
      token: sellerToken,
      body: { image: VALID_PNG_DATA_URL },
    });
    const imgUrl = uploadRes.data.url;

    const exchCreate = await apiJson<{ listing: { id: string } }>(ctx.baseUrl, '/api/listings', {
      method: 'POST',
      token: sellerToken,
      body: {
        format: 'bundle',
        type: 'Exchange',
        title: 'Study Lamp + Whiteboard Exchange Bundle',
        description: 'Trading two clean dorm study items for a scientific calculator.',
        category: 'Study Gear',
        condition: 'Good',
        handoverSpot: 'MET Canteen',
        swapFor: 'Casio fx-991EX',
        bundleItems: ['Adjustable LED Desk Lamp', 'Magnetic Whiteboard 2x1.5ft'],
        images: [imgUrl],
      },
    });
    assert.equal(exchCreate.status, 201);
    const exchListingId = exchCreate.data.listing.id;

    await apiJson(ctx.baseUrl, `/api/admin/listings/${exchListingId}/decision`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'Approved', reason: 'Bundle exchange approved.' },
    });

    // Favorites add, list, and delete
    const favAdd = await apiJson<{ favorited: boolean }>(
      ctx.baseUrl,
      `/api/favorites/${exchListingId}`,
      { method: 'POST', token: buyer1Token }
    );
    assert.equal(favAdd.status, 200);
    assert.equal(favAdd.data.favorited, true);

    const favList = await apiJson<{ favoriteIds: string[] }>(ctx.baseUrl, '/api/favorites', {
      token: buyer1Token,
    });
    assert.ok(favList.data.favoriteIds.includes(exchListingId));

    const favDel = await apiJson<{ favorited: boolean }>(
      ctx.baseUrl,
      `/api/favorites/${exchListingId}`,
      { method: 'DELETE', token: buyer1Token }
    );
    assert.equal(favDel.status, 200);
    assert.equal(favDel.data.favorited, false);

    // Exchange request requires swapOffer
    const missingSwap = await apiJson(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer1Token,
      body: { listingId: exchListingId, handoverSlot: 'Today 3:00 PM' },
    });
    assert.equal(missingSwap.status, 400);

    // Buyer 1 submits valid Exchange request then cancels it
    const reqCancelable = await apiJson<{ request: { id: string } }>(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer1Token,
      body: {
        listingId: exchListingId,
        handoverSlot: 'Today 3:00 PM',
        swapOffer: 'Casio fx-991EX ClassWiz',
      },
    });
    assert.equal(reqCancelable.status, 201);

    const cancelRes = await apiJson<{ request: { status: string } }>(
      ctx.baseUrl,
      `/api/requests/${reqCancelable.data.request.id}/cancel`,
      { method: 'POST', token: buyer1Token }
    );
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.request.status, 'Cancelled');

    // Buyer 2 submits Exchange request, seller rejects it, then Buyer 2 submits again and seller accepts
    const reqToReject = await apiJson<{ request: { id: string } }>(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer2Token,
      body: {
        listingId: exchListingId,
        handoverSlot: 'Tomorrow 11:00 AM',
        swapOffer: 'Texas Instruments BA II',
      },
    });
    assert.equal(reqToReject.status, 201);

    const rejectRes = await apiJson<{ request: { status: string } }>(
      ctx.baseUrl,
      `/api/requests/${reqToReject.data.request.id}/reject`,
      { method: 'POST', token: sellerToken, body: { reason: 'Prefer Casio model.' } }
    );
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.request.status, 'Rejected');

    const reqAccept2 = await apiJson<{ request: { id: string } }>(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token: buyer2Token,
      body: {
        listingId: exchListingId,
        handoverSlot: 'Tomorrow 1:00 PM',
        swapOffer: 'Casio fx-991EX',
      },
    });
    assert.equal(reqAccept2.status, 201);

    const accept2 = await apiJson<{ handover: { id: string } }>(
      ctx.baseUrl,
      `/api/requests/${reqAccept2.data.request.id}/accept`,
      { method: 'POST', token: sellerToken }
    );
    assert.equal(accept2.status, 200);
    const ho2Id = accept2.data.handover.id;

    // 5. Handover plan update + NoShow outcome + admin reopen_listing force-action
    const planRes = await apiJson<{ handover: { campusLocation: string; notes: string } }>(
      ctx.baseUrl,
      `/api/handovers/${ho2Id}`,
      {
        method: 'PATCH',
        token: buyer2Token,
        body: { campusLocation: 'Main Atrium', notes: 'Near notice board.' },
      }
    );
    assert.equal(planRes.status, 200);
    assert.equal(planRes.data.handover.campusLocation, 'Main Atrium');

    const outcomeRes = await apiJson<{ handover: { status: string } }>(
      ctx.baseUrl,
      `/api/handovers/${ho2Id}/outcome`,
      {
        method: 'POST',
        token: sellerToken,
        body: { outcome: 'NoShow', reason: 'Buyer did not arrive within 20 minutes.' },
      }
    );
    assert.equal(outcomeRes.status, 200);
    assert.equal(outcomeRes.data.handover.status, 'NoShow');

    const reopenRes = await apiJson<{ handover: { status: string } }>(
      ctx.baseUrl,
      `/api/admin/handovers/${ho2Id}/force-action`,
      {
        method: 'POST',
        token: adminToken,
        body: { action: 'reopen_listing', reason: 'Verified no-show; reopen item for campus.' },
      }
    );
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.data.handover.status, 'Cancelled');

    // 6. Report listing & admin resolve with removeTargetListing=true
    const reportRes = await apiJson<{ report: { id: string; status: string } }>(
      ctx.baseUrl,
      '/api/reports',
      {
        method: 'POST',
        token: buyer1Token,
        body: {
          targetType: 'listing',
          targetId: exchListingId,
          reasonCategory: 'Duplicate',
          details: 'Flagged for moderation check.',
        },
      }
    );
    assert.equal(reportRes.status, 201);

    const resolveRes = await apiJson<{ report: { status: string } }>(
      ctx.baseUrl,
      `/api/admin/reports/${reportRes.data.report.id}/resolve`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          status: 'Resolved',
          resolutionNote: 'Removed per moderation review.',
          removeTargetListing: true,
        },
      }
    );
    assert.equal(resolveRes.status, 200);
    assert.equal(resolveRes.data.report.status, 'Resolved');

    const removedDetail = await apiJson(ctx.baseUrl, `/api/listings/${exchListingId}`);
    assert.equal(removedDetail.status, 404);

    // 7. Admin category create & deactivate + notifications read-all
    const catRes = await apiJson<{ category: { id: string; isActive: boolean } }>(
      ctx.baseUrl,
      '/api/admin/categories',
      { method: 'POST', token: adminToken, body: { name: 'Lab Coats & Kits' } }
    );
    assert.equal(catRes.status, 201);

    const catPatch = await apiJson<{ category: { isActive: boolean } }>(
      ctx.baseUrl,
      `/api/admin/categories/${catRes.data.category.id}`,
      { method: 'PATCH', token: adminToken, body: { isActive: false } }
    );
    assert.equal(catPatch.status, 200);
    assert.equal(catPatch.data.category.isActive, false);

    const readAll = await apiJson<{ ok: boolean }>(ctx.baseUrl, '/api/notifications/read-all', {
      method: 'POST',
      token: sellerToken,
    });
    assert.equal(readAll.status, 200);
    assert.equal(readAll.data.ok, true);

    // 8. Error handling checks: invalid price range (400), malformed JSON (400), unknown API route (404)
    const badRange = await apiJson<{ code: string }>(
      ctx.baseUrl,
      '/api/listings?minPrice=500&maxPrice=100'
    );
    assert.equal(badRange.status, 400);
    assert.equal(badRange.data.code, 'VALIDATION_ERROR');

    const badJsonRaw = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRaw.status, 400);

    const notFoundApi = await apiJson<{ code: string }>(ctx.baseUrl, '/api/does-not-exist');
    assert.equal(notFoundApi.status, 404);
    assert.equal(notFoundApi.data.code, 'NOT_FOUND');
  });
});
