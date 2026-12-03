import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AppNotification,
  AppView,
  AuditLogEntry,
  Handover,
  HandoverSpot,
  Listing,
  ListingCategory,
  ListingCondition,
  ListingFormat,
  ModerationReport,
  PurchaseRequest,
  StudentRecord,
  TransactionType,
  VerificationStatus,
} from '../types';
import {
  INITIAL_AUDIT_LOGS,
  INITIAL_CURRENT_STUDENT,
  INITIAL_FAVORITES,
  INITIAL_HANDOVERS,
  INITIAL_LISTINGS,
  INITIAL_NOTIFICATIONS,
  INITIAL_REPORTS,
  INITIAL_REQUESTS,
  INITIAL_STUDENT_QUEUE,
  STITCH_IMAGES,
} from '../data/seedData';

interface ReLoopState {
  listings: Listing[];
  requests: PurchaseRequest[];
  handovers: Handover[];
  favorites: string[];
  notifications: AppNotification[];
  studentQueue: StudentRecord[];
  reports: ModerationReport[];
  auditLogs: AuditLogEntry[];
  currentStudent: StudentRecord;
}

interface ReLoopContextValue extends ReLoopState {
  currentView: AppView;
  selectedListingId: string;
  browseClearanceFilter: boolean;
  setBrowseClearanceFilter: (val: boolean) => void;
  navigate: (view: AppView, options?: { listingId?: string; clearanceOnly?: boolean }) => void;
  toggleFavorite: (listingId: string) => void;
  submitRequest: (params: {
    listing: Listing;
    handoverWindow: string;
    note: string;
  }) => void;
  cancelSentRequest: (requestId: string) => void;
  respondToReceivedRequest: (requestId: string, decision: 'Accepted' | 'Rejected') => void;
  confirmBuyerHandover: (handoverId: string) => void;
  cancelHandover: (handoverId: string, reason: string) => void;
  submitHandoverReview: (handoverId: string, rating: number, comment: string) => void;
  createListing: (params: {
    format: ListingFormat;
    type: TransactionType;
    title: string;
    price: number;
    swapFor?: string;
    bundleItems?: string[];
    category: ListingCategory;
    condition: ListingCondition;
    handoverSpot: HandoverSpot;
    description: string;
    imageUrl: string;
    isClearance: boolean;
  }) => Listing;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;
  updateDefaultSpot: (spot: HandoverSpot) => void;
  setCurrentVerificationState: (status: VerificationStatus, details?: Partial<StudentRecord>) => void;
  moderateStudent: (studentId: string, decision: 'Verified' | 'Rejected', reason?: string) => void;
  moderateListing: (listingId: string, decision: 'Approved' | 'Rejected', reason?: string) => void;
  reportListing: (listing: Listing, reason: string, details: string) => void;
  resolveReport: (reportId: string, outcome: 'Resolved' | 'Dismissed') => void;
  resetDemoState: () => void;
}

const STORAGE_KEY = 'reloop_met_iom_state_v1';

const defaultState: ReLoopState = {
  listings: INITIAL_LISTINGS,
  requests: INITIAL_REQUESTS,
  handovers: INITIAL_HANDOVERS,
  favorites: INITIAL_FAVORITES,
  notifications: INITIAL_NOTIFICATIONS,
  studentQueue: INITIAL_STUDENT_QUEUE,
  reports: INITIAL_REPORTS,
  auditLogs: INITIAL_AUDIT_LOGS,
  currentStudent: INITIAL_CURRENT_STUDENT,
};

const ReLoopContext = createContext<ReLoopContextValue | null>(null);

export const ReLoopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ReLoopState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.listings)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to default seed state
    }
    return defaultState;
  });

  const [currentView, setCurrentView] = useState<AppView>('browse');
  const [selectedListingId, setSelectedListingId] = useState<string>('listing-1');
  const [browseClearanceFilter, setBrowseClearanceFilter] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const navigate = (
    view: AppView,
    options?: { listingId?: string; clearanceOnly?: boolean }
  ) => {
    if (options?.listingId) {
      setSelectedListingId(options.listingId);
    }
    if (typeof options?.clearanceOnly === 'boolean') {
      setBrowseClearanceFilter(options.clearanceOnly);
    }
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleFavorite = (listingId: string) => {
    setState((prev) => {
      const exists = prev.favorites.includes(listingId);
      return {
        ...prev,
        favorites: exists
          ? prev.favorites.filter((id) => id !== listingId)
          : [listingId, ...prev.favorites],
      };
    });
  };

  const submitRequest = ({
    listing,
    handoverWindow,
    note,
  }: {
    listing: Listing;
    handoverWindow: string;
    note: string;
  }) => {
    setState((prev) => {
      const alreadyActive = prev.requests.some(
        (r) =>
          r.direction === 'sent' &&
          r.listingId === listing.id &&
          (r.status === 'Pending' || r.status === 'Accepted')
      );
      if (alreadyActive) return prev;

      const newRequest: PurchaseRequest = {
        id: `req-${Date.now()}`,
        listingId: listing.id,
        listingCode: listing.code,
        listingTitle: listing.shortTitle || listing.title,
        listingType: listing.type,
        listingPrice: listing.price,
        direction: 'sent',
        requesterName: prev.currentStudent.name,
        requesterVerified: prev.currentStudent.verificationStatus === 'Verified',
        sellerName: listing.sellerName,
        handoverWindow,
        note: note.trim() || `Interested in picking up at ${listing.handoverSpot}.`,
        timeAgo: 'Just now',
        status: 'Pending',
      };

      const newNotif: AppNotification = {
        id: `notif-${Date.now()}`,
        actor: 'Request Sent',
        summary: `Request sent to ${listing.sellerName} for ${listing.shortTitle}.`,
        messageHtml: `Request sent to <strong>${listing.sellerName}</strong> for ${listing.shortTitle}.`,
        timeAgo: 'Just now',
        unread: true,
        targetView: 'requests',
      };

      return {
        ...prev,
        requests: [newRequest, ...prev.requests],
        notifications: [newNotif, ...prev.notifications],
      };
    });
  };

  const cancelSentRequest = (requestId: string) => {
    setState((prev) => ({
      ...prev,
      requests: prev.requests.map((req) =>
        req.id === requestId ? { ...req, status: 'Cancelled' } : req
      ),
    }));
  };

  const respondToReceivedRequest = (
    requestId: string,
    decision: 'Accepted' | 'Rejected'
  ) => {
    setState((prev) => {
      const target = prev.requests.find((r) => r.id === requestId);
      if (!target) return prev;

      const updatedRequests = prev.requests.map((req) => {
        if (req.id === requestId) {
          return { ...req, status: decision };
        }
        // One-buyer rule: accepting one request automatically closes competing pending requests for same listing
        if (
          decision === 'Accepted' &&
          req.direction === 'received' &&
          req.listingId === target.listingId &&
          req.status === 'Pending'
        ) {
          return { ...req, status: 'Closed' as const };
        }
        return req;
      });

      let updatedHandovers = prev.handovers;
      let updatedListings = prev.listings;
      let updatedNotifications = prev.notifications;

      if (decision === 'Accepted') {
        const listing = prev.listings.find((l) => l.id === target.listingId);
        const newHandover: Handover = {
          id: `ho-${Date.now()}`,
          code: `HO-2026-${Math.floor(100 + Math.random() * 899)}`,
          listingId: target.listingId,
          listingTitle: target.listingTitle,
          listingImage: listing?.imageUrl || STITCH_IMAGES.kettle,
          sellerName: prev.currentStudent.name,
          sellerShortName: prev.currentStudent.name,
          buyerName: target.requesterName,
          agreedTerms:
            target.listingType === 'Donate'
              ? 'Free'
              : target.listingType === 'Exchange'
                ? 'Swap'
                : `₹${target.listingPrice.toLocaleString('en-IN')}`,
          location: listing?.handoverSpot || 'Hostel Gate',
          plannedWindow: target.handoverWindow,
          sellerConfirmed: false,
          buyerConfirmed: true,
          buyerConfirmedAt: 'Pending meeting',
          status: 'Active',
        };
        updatedHandovers = [newHandover, ...prev.handovers];
        updatedListings = prev.listings.map((l) =>
          l.id === target.listingId ? { ...l, availability: 'Reserved' } : l
        );
        updatedNotifications = [
          {
            id: `notif-${Date.now()}`,
            actor: target.requesterName,
            summary: `accepted for ${target.listingTitle}. Handover ${newHandover.code} created.`,
            messageHtml: `You accepted <strong>${target.requesterName}</strong> for ${target.listingTitle}.`,
            timeAgo: 'Just now',
            unread: true,
            targetView: 'requests',
          },
          ...prev.notifications,
        ];
      }

      return {
        ...prev,
        requests: updatedRequests,
        handovers: updatedHandovers,
        listings: updatedListings,
        notifications: updatedNotifications,
      };
    });
  };

  const confirmBuyerHandover = (handoverId: string) => {
    setState((prev) => {
      const target = prev.handovers.find((h) => h.id === handoverId);
      if (!target) return prev;

      const updatedHandovers = prev.handovers.map((h) => {
        if (h.id !== handoverId) return h;
        const isSellerMe = h.sellerName === prev.currentStudent.name;
        const nextSellerConfirmed = isSellerMe ? true : h.sellerConfirmed;
        const nextBuyerConfirmed = isSellerMe ? h.buyerConfirmed : true;
        const bothDone = nextSellerConfirmed && nextBuyerConfirmed;
        return {
          ...h,
          sellerConfirmed: nextSellerConfirmed,
          sellerConfirmedAt: isSellerMe ? 'Confirmed just now' : h.sellerConfirmedAt,
          buyerConfirmed: nextBuyerConfirmed,
          buyerConfirmedAt: !isSellerMe ? 'Confirmed just now' : h.buyerConfirmedAt,
          status: bothDone ? ('Completed' as const) : ('Active' as const),
        };
      });

      const completedNow = updatedHandovers.find((h) => h.id === handoverId)?.status === 'Completed';

      return {
        ...prev,
        handovers: updatedHandovers,
        listings: completedNow
          ? prev.listings.map((l) =>
              l.id === target.listingId ? { ...l, availability: 'Completed' } : l
            )
          : prev.listings,
        auditLogs: completedNow
          ? [
              {
                id: `log-${Date.now()}`,
                timestamp: 'Just now',
                operator: 'System (Dual-Confirm)',
                action: 'Handover Completed',
                target: `${target.code} · ${target.listingTitle}`,
                outcome: 'Closed & Review Unlocked',
              },
              ...prev.auditLogs,
            ]
          : prev.auditLogs,
      };
    });
  };

  const cancelHandover = (handoverId: string, reason: string) => {
    setState((prev) => {
      const target = prev.handovers.find((h) => h.id === handoverId);
      if (!target) return prev;
      return {
        ...prev,
        handovers: prev.handovers.map((h) =>
          h.id === handoverId
            ? { ...h, status: 'Cancelled', cancelReason: reason }
            : h
        ),
        listings: prev.listings.map((l) =>
          l.id === target.listingId ? { ...l, availability: 'Open' } : l
        ),
        reports: [
          {
            id: `rep-${Date.now()}`,
            listingId: target.listingId,
            listingTitle: `${target.listingTitle} (${target.code})`,
            reporterName: prev.currentStudent.name,
            reason: 'Handover Cancelled / No-Show',
            details: reason,
            reportedAgo: 'Just now',
            status: 'Open',
          },
          ...prev.reports,
        ],
      };
    });
  };

  const submitHandoverReview = (handoverId: string, rating: number, comment: string) => {
    setState((prev) => ({
      ...prev,
      handovers: prev.handovers.map((h) =>
        h.id === handoverId
          ? {
              ...h,
              reviewSubmitted: {
                rating,
                comment: comment.trim() || 'Smooth campus handover.',
                submittedAt: 'Just now',
              },
            }
          : h
      ),
    }));
  };

  const createListing = (params: {
    format: ListingFormat;
    type: TransactionType;
    title: string;
    price: number;
    swapFor?: string;
    bundleItems?: string[];
    category: ListingCategory;
    condition: ListingCondition;
    handoverSpot: HandoverSpot;
    description: string;
    imageUrl: string;
    isClearance: boolean;
  }) => {
    const code = `RL-2026-${Math.floor(155 + Math.random() * 840)}`;
    const newListing: Listing = {
      id: `listing-${Date.now()}`,
      code,
      title: params.title,
      shortTitle:
        params.title.length > 24 ? `${params.title.slice(0, 22).trim()}…` : params.title,
      format: params.format,
      type: params.type,
      category: params.category,
      condition: params.condition,
      handoverSpot: params.handoverSpot,
      price: params.type === 'Sell' ? params.price : 0,
      swapFor: params.type === 'Exchange' ? params.swapFor : undefined,
      bundleItems: params.format === 'bundle' ? params.bundleItems : undefined,
      description:
        params.description.trim() ||
        'Submitted for campus peer reuse at MET Institute of Management.',
      imageUrl: params.imageUrl,
      imageAlt: params.title,
      sellerId: state.currentStudent.id,
      sellerName: state.currentStudent.name,
      sellerShortName: `${state.currentStudent.name.split(' ')[0]} ${
        state.currentStudent.name.split(' ')[1]?.[0] || ''
      }.`.trim(),
      sellerInitials: state.currentStudent.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      sellerBatch: state.currentStudent.programBatch,
      sellerCompletedHandovers: 4,
      sellerRating: 4.9,
      sellerReviewsCount: 4,
      isClearance: params.isClearance,
      status: 'Pending Review',
      postedAgo: 'Just now',
      createdAt: Date.now(),
      availability: 'Open',
    };

    setState((prev) => ({
      ...prev,
      listings: [newListing, ...prev.listings],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          actor: 'Moderation Queue',
          summary: `Your listing ${newListing.shortTitle} entered Pending Moderation.`,
          messageHtml: `Your listing <strong>${newListing.shortTitle}</strong> entered Pending Moderation.`,
          timeAgo: 'Just now',
          unread: true,
          targetView: 'dashboard',
        },
        ...prev.notifications,
      ],
    }));

    return newListing;
  };

  const markAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, unread: false })),
    }));
  };

  const markNotificationRead = (id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, unread: false } : n
      ),
    }));
  };

  const updateDefaultSpot = (spot: HandoverSpot) => {
    setState((prev) => ({
      ...prev,
      currentStudent: { ...prev.currentStudent, defaultSpot: spot },
    }));
  };

  const setCurrentVerificationState = (
    status: VerificationStatus,
    details?: Partial<StudentRecord>
  ) => {
    setState((prev) => {
      const updatedCurrent: StudentRecord = {
        ...prev.currentStudent,
        ...details,
        verificationStatus: status,
        submittedAgo: status === 'Pending' ? 'Submitted just now' : prev.currentStudent.submittedAgo,
      };
      const existsInQueue = prev.studentQueue.some((s) => s.id === updatedCurrent.id);
      const nextQueue =
        status === 'Pending'
          ? existsInQueue
            ? prev.studentQueue.map((s) => (s.id === updatedCurrent.id ? updatedCurrent : s))
            : [updatedCurrent, ...prev.studentQueue]
          : prev.studentQueue.map((s) => (s.id === updatedCurrent.id ? updatedCurrent : s));

      return {
        ...prev,
        currentStudent: updatedCurrent,
        studentQueue: nextQueue,
      };
    });
  };

  const moderateStudent = (
    studentId: string,
    decision: 'Verified' | 'Rejected',
    reason?: string
  ) => {
    setState((prev) => {
      const target = prev.studentQueue.find((s) => s.id === studentId);
      const updatedQueue = prev.studentQueue.map((s) =>
        s.id === studentId
          ? {
              ...s,
              verificationStatus: decision,
              rejectionReason: decision === 'Rejected' ? reason : undefined,
            }
          : s
      );
      const isCurrent = prev.currentStudent.id === studentId;
      return {
        ...prev,
        studentQueue: updatedQueue,
        currentStudent: isCurrent
          ? {
              ...prev.currentStudent,
              verificationStatus: decision,
              rejectionReason: decision === 'Rejected' ? reason : undefined,
            }
          : prev.currentStudent,
        auditLogs: target
          ? [
              {
                id: `log-${Date.now()}`,
                timestamp: 'Just now',
                operator: 'Dr. Kulkarni',
                action: `Student ${decision}`,
                target: `${target.name} (${target.enrolmentNumber})`,
                outcome:
                  decision === 'Verified'
                    ? 'Full Marketplace Access Granted'
                    : reason || 'ID Rejected',
              },
              ...prev.auditLogs,
            ]
          : prev.auditLogs,
      };
    });
  };

  const moderateListing = (
    listingId: string,
    decision: 'Approved' | 'Rejected',
    reason?: string
  ) => {
    setState((prev) => {
      const target = prev.listings.find((l) => l.id === listingId);
      const updatedListings = prev.listings.map((l) =>
        l.id === listingId
          ? {
              ...l,
              status: decision,
              rejectionReason: decision === 'Rejected' ? reason : undefined,
            }
          : l
      );
      const shouldNotifySeller = target && target.sellerId === prev.currentStudent.id;
      return {
        ...prev,
        listings: updatedListings,
        notifications: shouldNotifySeller
          ? [
              {
                id: `notif-${Date.now()}`,
                actor: 'Admin Moderation',
                summary: `Your listing ${target.shortTitle} was ${decision.toLowerCase()} by Admin.`,
                messageHtml: `Your listing <strong>${target.shortTitle}</strong> was ${decision.toLowerCase()} by Admin.`,
                timeAgo: 'Just now',
                unread: true,
                targetView: 'dashboard',
              },
              ...prev.notifications,
            ]
          : prev.notifications,
        auditLogs: target
          ? [
              {
                id: `log-${Date.now()}`,
                timestamp: 'Just now',
                operator: 'Dr. Kulkarni',
                action: `Listing ${decision}`,
                target: `${target.shortTitle} (${target.code})`,
                outcome:
                  decision === 'Approved' ? 'Published to Browse' : reason || 'Rejected by Admin',
              },
              ...prev.auditLogs,
            ]
          : prev.auditLogs,
      };
    });
  };

  const reportListing = (listing: Listing, reason: string, details: string) => {
    setState((prev) => ({
      ...prev,
      reports: [
        {
          id: `rep-${Date.now()}`,
          listingId: listing.id,
          listingTitle: listing.shortTitle,
          reporterName: prev.currentStudent.name,
          reason,
          details,
          reportedAgo: 'Just now',
          status: 'Open',
        },
        ...prev.reports,
      ],
    }));
  };

  const resolveReport = (reportId: string, outcome: 'Resolved' | 'Dismissed') => {
    setState((prev) => {
      const target = prev.reports.find((r) => r.id === reportId);
      return {
        ...prev,
        reports: prev.reports.map((r) =>
          r.id === reportId ? { ...r, status: outcome } : r
        ),
        auditLogs: target
          ? [
              {
                id: `log-${Date.now()}`,
                timestamp: 'Just now',
                operator: 'Dr. Kulkarni',
                action: `Report ${outcome}`,
                target: `${target.listingTitle} (${target.reason})`,
                outcome: `Marked ${outcome}`,
              },
              ...prev.auditLogs,
            ]
          : prev.auditLogs,
      };
    });
  };

  const resetDemoState = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(defaultState);
  };

  return (
    <ReLoopContext.Provider
      value={{
        ...state,
        currentView,
        selectedListingId,
        browseClearanceFilter,
        setBrowseClearanceFilter,
        navigate,
        toggleFavorite,
        submitRequest,
        cancelSentRequest,
        respondToReceivedRequest,
        confirmBuyerHandover,
        cancelHandover,
        submitHandoverReview,
        createListing,
        markAllNotificationsRead,
        markNotificationRead,
        updateDefaultSpot,
        setCurrentVerificationState,
        moderateStudent,
        moderateListing,
        reportListing,
        resolveReport,
        resetDemoState,
      }}
    >
      {children}
    </ReLoopContext.Provider>
  );
};

export const useReLoop = () => {
  const ctx = useContext(ReLoopContext);
  if (!ctx) throw new Error('useReLoop must be used inside ReLoopProvider');
  return ctx;
};
