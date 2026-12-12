import { useLocation, useNavigate } from "react-router-dom";
import React, {
  useEffect,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  MdReply,
  MdAddReaction,
  MdDone,
  MdDoneAll,
  MdBlock,
  MdImage,
  MdClose,
  MdDownload,
  MdChevronLeft,
  MdChevronRight,
} from "react-icons/md";

import EmojiPicker from "emoji-picker-react";
import { MdStar } from "react-icons/md";
import API from "../utils/axios";
import socket from "../utils/socket";
import { MdKeyboardDoubleArrowDown } from "react-icons/md";
import { AuthContext } from "../context/AuthContext";

import "./MessageList.css";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export default function MessageList({
  selectedUser,
  messages,
  setMessages,
  setReplyMessage,
  selectedMessages,
  setSelectedMessages,
  animatedStarIds,
  jumpToMessageId,
  retryUpload,
  cancelUpload,
}) {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
const location = useLocation();

const hasJumped = useRef(false);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);

const isInitialLoad = useRef(true);


const [showScrollButton, setShowScrollButton] =
  useState(false);
  const [floatingDate, setFloatingDate] =
  useState("");

const [showFloatingDate, setShowFloatingDate] =
  useState(false);

const floatingDateTimer = useRef(null);
  const messageRefs = useRef({});
  const [unreadCount, setUnreadCount] =
  useState(0);
const [loading, setLoading] = useState(false);
const [firstUnreadMessageId, setFirstUnreadMessageId] =
  useState(null);

const unreadDividerRef = useRef(null);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const touchEndX = useRef(0);
  const longPressTimer = useRef(null);

  const [swipingId, setSwipingId] = useState(null);
  const [swipeDistance, setSwipeDistance] = useState(0);
  const [pickerTarget, setPickerTarget] = useState(null);
  const [selectedMessageId, setSelectedMessageId] =
  useState(null);
  /* ================= IMAGE VIEWER ================= */

const [imageViewer, setImageViewer] = useState(null);
const [viewerScale, setViewerScale] = useState(1);
const [viewerPosition, setViewerPosition] = useState({
  x: 0,
  y: 0,
});
const viewerHistoryActive = useRef(false);
const viewerGesture = useRef({
  initialDistance: 0,
  initialScale: 1,
  startX: 0,
  startY: 0,
  lastX: 0,
  lastY: 0,
  lastTap: 0,
  wasPinching: false,
});

const suppressImageClick = useRef(false);
  const toggleMessageSelection = (
  messageId
) => {
  setSelectedMessages((prev) => {
    if (prev.includes(messageId)) {
      return prev.filter(
        (id) => id !== messageId
      );
    }

    return [...prev, messageId];
  });
};
  /* ================= FETCH ================= */

  const fetchMessages = async () => {
  if (!selectedUser) return;

  setLoading(true);

  try {
    const { data } = await API.get(
      `/messages/${user._id}/${selectedUser._id}`
    );

    setMessages(data.messages);

    setUnreadCount(data.unreadCount);

    setFirstUnreadMessageId(
      data.firstUnreadMessageId
    );
  } catch (error) {
    console.error(
      "Failed to fetch messages:",
      error.message
    );
  } finally {
    setLoading(false);
  }
};

  useEffect(() => {
    fetchMessages();
  }, [selectedUser]);
  useEffect(() => {
  if (selectedMessages.length !== 1) {
    setSelectedMessageId(null);
    setPickerTarget(null);
  }
}, [selectedMessages]);
  /* ================= SOCKET ================= */

  useEffect(() => {
    const handleUpdate = (message) => {
      const senderId = String(message.sender);
      const receiverId = String(message.receiver);
      const selectedId = String(selectedUser?._id);

      if (senderId === selectedId || receiverId === selectedId) {
        setMessages((prev) => {
          const exists = prev.some((m) => m._id === message._id);

          if (exists) {
            return prev.map((m) =>
              m._id === message._id ? message : m
            );
          }

          return [...prev, message];
        });
      }
    };

    socket.on("receiveMessage", handleUpdate);
    socket.on("messageStatusUpdated", handleUpdate);
    socket.on("messageReactionUpdated", handleUpdate);

    return () => {
      socket.off("receiveMessage", handleUpdate);
      socket.off("messageStatusUpdated", handleUpdate);
      socket.off("messageReactionUpdated", handleUpdate);
    };
  }, [selectedUser, setMessages]);

  /* ================= MARK CONVERSATION READ ================= */

useEffect(() => {
  if (!selectedUser) return;

  const markConversationRead = async () => {
    try {
      await API.put(
        "/messages/read-conversation",
        {
          senderId: selectedUser._id,
          receiverId: user._id,
        }
      );

      setMessages((prev) =>
        prev.map((msg) =>
          String(msg.sender) ===
          String(selectedUser._id)
            ? {
                ...msg,
                status: "read",
              }
            : msg
        )
      );

      socket.emit(
        "conversationRead",
        {
          senderId: selectedUser._id,
          receiverId: user._id,
        }
      );
    } catch (err) {
      console.log(err);
    }
  };

  markConversationRead();
}, [selectedUser]);

  /* ================= AUTO SCROLL ================= */
   useEffect(() => {
  isInitialLoad.current = true;
}, [selectedUser]);

   useEffect(() => {
  const container =
    messagesContainerRef.current;

  if (!container) return;

  const handleScroll = () => {
  const distance =
    container.scrollHeight -
    container.scrollTop -
    container.clientHeight;

  setShowScrollButton(distance > 80);

  // Find first visible date
  const separators =
    container.querySelectorAll(".date-separator");

  let visibleSeparator = null;

  for (const separator of separators) {
    const rect =
      separator.getBoundingClientRect();

    const containerRect =
      container.getBoundingClientRect();

    if (rect.top >= containerRect.top - 5) {
      visibleSeparator = separator;
      setFloatingDate(
        separator.dataset.date
      );
      break;
    }
  }

  // Detect beginning of a new scroll movement
  if (
    floatingDateTimer.current === null ||
    typeof floatingDateTimer.current !== "object"
  ) {
    floatingDateTimer.current = {
      timer: null,
      startScrollTop: container.scrollTop,
      startDate: visibleSeparator
        ?.dataset.date || "",
    };
  }

  const startScrollTop =
    floatingDateTimer.current.startScrollTop;

  const startDate =
    floatingDateTimer.current.startDate;

  const scrollDistance =
    Math.abs(
      container.scrollTop -
      startScrollTop
    );

  const halfScreen =
    container.clientHeight / 2;

  // Check whether a different date separator
  // has appeared during this movement
  const dateChanged =
    visibleSeparator &&
    visibleSeparator.dataset.date !==
      startDate;

  if (
    scrollDistance >= halfScreen ||
    dateChanged
  ) {
    setShowFloatingDate(true);

    clearTimeout(
      floatingDateTimer.current.timer
    );

    floatingDateTimer.current.timer =
      setTimeout(() => {
        setShowFloatingDate(false);

        floatingDateTimer.current = {
          timer: null,
          startScrollTop:
            container.scrollTop,
          startDate:
            visibleSeparator
              ?.dataset.date || "",
        };
      }, 700);
  } else {
    setShowFloatingDate(false);
  }
};

  container.addEventListener(
    "scroll",
    handleScroll
  );

  return () => {
  container.removeEventListener(
    "scroll",
    handleScroll
  );

};
}, [selectedUser]);

   useLayoutEffect(() => {
  const container = messagesContainerRef.current;

  if (!container) return;

  // Don't auto-scroll if we're jumping from Starred
  if (
    jumpToMessageId &&
    isInitialLoad.current
  ) {
    isInitialLoad.current = false;
    return;
  }

  if (
    isInitialLoad.current &&
    messages.length > 0
  ) {
  isInitialLoad.current = false;

  requestAnimationFrame(() => {

    if (
  unreadCount > 0 &&
  firstUnreadMessageId
) {
  const firstUnreadIndex =
    messages.findIndex(
      (m) =>
        m._id ===
        firstUnreadMessageId
    );

  const targetIndex =
    Math.max(
      firstUnreadIndex - 3,
      0
    );

  const targetMessage =
    messages[targetIndex];

  if (
    targetMessage &&
    messageRefs.current[
      targetMessage._id
    ]
  ) {
    messageRefs.current[
      targetMessage._id
    ].scrollIntoView({
      block: "start",
    });
  }
} else {
  container.scrollTop =
    container.scrollHeight;
}

  });

  return;
}

  // Only auto jump if already near bottom
  const distanceFromBottom =
    container.scrollHeight -
    container.scrollTop -
    container.clientHeight;

  if (distanceFromBottom < 120) {
    container.scrollTop =
      container.scrollHeight;
  }
}, [messages]);

useEffect(() => {
  if (!jumpToMessageId) return;

  const tryJump = () => {
    const row =
      messageRefs.current[jumpToMessageId]
        ?.closest(".message-row");

    if (!row) {
      requestAnimationFrame(tryJump);
      return;
    }

    row.scrollIntoView({
  block: "center",
  behavior: "auto",
});

row.classList.add("highlight-message");

setTimeout(() => {
  row.classList.remove("highlight-message");

  navigate(location.pathname, {
    replace: true,
    state: {},
  });
}, 2000);
  };

  tryJump();
}, [jumpToMessageId, messages]);
  /*===== EMOJI PICKER LOCK SCROLL ====== */
  useEffect(() => {
  if (pickerTarget) {
    document.body.style.overflow =
      "hidden";
  } else {
    document.body.style.overflow =
      "";
  }

  return () => {
    document.body.style.overflow =
      "";
  };
}, [pickerTarget]);

/* ================= IMAGE VIEWER LOCK / KEYBOARD ================= */

useEffect(() => {
  if (!imageViewer) return;

  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      closeImageViewer();
    }

    if (e.key === "ArrowLeft") {
      navigateViewer(-1);
    }

    if (e.key === "ArrowRight") {
      navigateViewer(1);
    }
  };

  window.addEventListener("keydown", handleKeyDown);

  return () => {
    document.body.style.overflow = previousOverflow;
    window.removeEventListener("keydown", handleKeyDown);
  };
}, [imageViewer]);


/* ================= PHONE BACK NAVIGATION ================= */

useEffect(() => {
  const handlePopState = (event) => {
    if (!viewerHistoryActive.current) return;

    // Remove the temporary marker from the
    // history entry underneath the image viewer.
    if (event.state?.__imageViewerReturn) {
      const {
        __imageViewerReturn,
        ...previousState
      } = event.state;

      window.history.replaceState(
        previousState,
        ""
      );
    }

    viewerHistoryActive.current = false;

    setImageViewer(null);
    resetViewerZoom();
  };

  window.addEventListener(
    "popstate",
    handlePopState
  );

  return () => {
    window.removeEventListener(
      "popstate",
      handlePopState
    );
  };
}, []);

  /* ================= STATUS ICON ================= */

  const getStatusIcon = (message) => {
  if (String(message.sender) !== String(user._id)) return null;

  switch (message.status) {
    case "sending":
      return (
        <span className="msg-status-icon">
          ⏰
        </span>
      );

    case "sent":
      return (
        <MdDone className="msg-status-icon" />
      );

    case "delivered":
      return (
        <MdDoneAll className="msg-status-icon" />
      );

    case "read":
      return (
        <MdDoneAll
          className="msg-status-icon read"
        />
      );

    default:
      return (
        <MdDone className="msg-status-icon" />
      );
  }
};

/* ================= IMAGE UPLOAD STATUS ================= */

const isUploadingImage = (message) =>
  message.mediaType === "image" &&
  message.uploadState === "uploading";

const isRetryableImage = (message) =>
  message.mediaType === "image" &&
  ["failed", "cancelled"].includes(message.uploadState);

  /* ================= REPLY JUMP ================= */

  const scrollToMessage = (messageId) => {
  const targetMessage = messages.find(
    (m) => m._id === messageId
  );

  if (
    !targetMessage ||
    targetMessage.deletedForEveryone
  ) {
    return;
  }

  const bubble = messageRefs.current[messageId];

if (!bubble) return;

const row = bubble.closest(".message-row");

if (!row) return;

row.scrollIntoView({
  behavior: "auto",
  block: "center",
});

row.classList.add("highlight-message");

setTimeout(() => {
  row.classList.remove("highlight-message");
}, 2000);
};

  /* ================= REACTIONS ================= */

  const sendReaction = async (messageId, emoji) => {
    socket.emit("reactMessage", {
      messageId,
      userId: user._id,
      emoji,
    });

    setSelectedMessageId(null);
    setPickerTarget(null);
  };

  const renderReactions = (message) => {
    if (!message.reactions?.length) return null;

    const grouped = {};

    message.reactions.forEach((r) => {
      grouped[r.emoji] = (grouped[r.emoji] || 0) + 1;
    });

    return (
      <div className="reaction-row">
        {Object.entries(grouped).map(([emoji, count]) => (
          <span key={emoji} className="reaction-chip">
            {emoji} {count > 1 ? count : ""}
          </span>
        ))}
      </div>
    );
  };

  /* ================= SWIPE ================= */

  const handleTouchStart = (
  e,
  message
) => {
    touchStartX.current = e.changedTouches[0].clientX;
    touchStartY.current =
  e.changedTouches[0].clientY;

    longPressTimer.current = setTimeout(() => {
  setSelectedMessages((prev) => {
    if (prev.includes(message._id)) {
      return prev;
    }

    return [...prev, message._id];
  });

  setSelectedMessageId(message._id);
}, 280);
  };

  const handleTouchMove = (e, message) => {
    clearTimeout(longPressTimer.current);

    const distance = e.changedTouches[0].clientX - touchStartX.current;

    if (distance > 0) {
      setSwipingId(message._id);
      setSwipeDistance(Math.min(distance, 100));
    }
  };

  const handleTouchEnd = (e, message) => {
    clearTimeout(longPressTimer.current);

    touchEndX.current = e.changedTouches[0].clientX;

    const deltaX =
  touchEndX.current -
  touchStartX.current;

const deltaY = Math.abs(
  e.changedTouches[0].clientY -
  touchStartY.current
);

if (
  deltaX > 95 &&
  deltaY < 30 &&
   !message.deletedForEveryone
) {
  setReplyMessage(message);
}

    setSwipingId(null);
    setSwipeDistance(0);
  };
  const getDateLabel = (date) => {
  const msgDate = new Date(date);

  const today = new Date();
  const yesterday = new Date();

  yesterday.setDate(today.getDate() - 1);

  const isToday =
    msgDate.toDateString() ===
    today.toDateString();

  const isYesterday =
    msgDate.toDateString() ===
    yesterday.toDateString();

  if (isToday) return "Today";

  if (isYesterday) return "Yesterday";

  return msgDate.toLocaleDateString([], {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};
  const jumpToBottom = () => {
  const container =
    messagesContainerRef.current;

  if (!container) return;

  container.scrollTop =
    container.scrollHeight;
};

/* ================= IMAGE VIEWER FUNCTIONS ================= */

const resetViewerZoom = () => {
  setViewerScale(1);
  setViewerPosition({ x: 0, y: 0 });
};

const closeImageViewer = () => {
  if (viewerHistoryActive.current) {
    window.history.back();
    return;
  }

  setImageViewer(null);
  resetViewerZoom();
};


const openImageViewer = (imageGroup, image) => {
  if (
    !image?.mediaUrl ||
    isUploadingImage(image) ||
    isRetryableImage(image) ||
    image.deletedForEveryone
  ) {
    return;
  }

  const availableImages = imageGroup.filter(
    (item) =>
      item.mediaUrl &&
      !isUploadingImage(item) &&
      !isRetryableImage(item) &&
      !item.deletedForEveryone
  );

  const selectedIndex = availableImages.findIndex(
    (item) => item._id === image._id
  );

  if (selectedIndex === -1) return;

  if (!viewerHistoryActive.current) {
    const currentState =
      window.history.state &&
      typeof window.history.state === "object"
        ? window.history.state
        : {};

    // Mark the current Chat history entry.
    window.history.replaceState(
      {
        ...currentState,
        __imageViewerReturn: true,
      },
      ""
    );

    // Create a separate history entry for the viewer.
    window.history.pushState(
      {
        ...currentState,
        __imageViewer: true,
      },
      ""
    );

    viewerHistoryActive.current = true;
  }

  setImageViewer({
    images: availableImages,
    index: selectedIndex,
  });

  resetViewerZoom();
};


const navigateViewer = (direction) => {
  setImageViewer((prev) => {
    if (!prev || prev.images.length <= 1) return prev;

    const nextIndex =
      (prev.index + direction + prev.images.length) %
      prev.images.length;

    return {
      ...prev,
      index: nextIndex,
    };
  });

  resetViewerZoom();
};

const getTouchDistance = (touch1, touch2) => {
  const dx = touch2.clientX - touch1.clientX;
  const dy = touch2.clientY - touch1.clientY;

  return Math.sqrt(dx * dx + dy * dy);
};

const handleViewerTouchStart = (e) => {
  const gesture = viewerGesture.current;

  if (e.touches.length === 2) {
    gesture.initialDistance = getTouchDistance(
      e.touches[0],
      e.touches[1]
    );

    gesture.initialScale = viewerScale;
    gesture.wasPinching = true;
    return;
  }

  if (e.touches.length === 1 && viewerScale > 1) {
    gesture.startX = e.touches[0].clientX;
    gesture.startY = e.touches[0].clientY;

    gesture.lastX = viewerPosition.x;
    gesture.lastY = viewerPosition.y;
  }
};

const handleViewerTouchMove = (e) => {
  const gesture = viewerGesture.current;

  if (e.touches.length === 2) {
    e.preventDefault();

    const currentDistance = getTouchDistance(
      e.touches[0],
      e.touches[1]
    );

    if (!gesture.initialDistance) return;

    const nextScale =
      gesture.initialScale *
      (currentDistance / gesture.initialDistance);

    setViewerScale(
      Math.min(4, Math.max(1, nextScale))
    );

    return;
  }

  if (e.touches.length === 1 && viewerScale > 1) {
    e.preventDefault();

    const deltaX =
      e.touches[0].clientX - gesture.startX;

    const deltaY =
      e.touches[0].clientY - gesture.startY;

    setViewerPosition({
      x: gesture.lastX + deltaX,
      y: gesture.lastY + deltaY,
    });
  }
};

const handleViewerTouchEnd = () => {
  const gesture = viewerGesture.current;

  if (gesture.wasPinching) {
    gesture.wasPinching = false;
    gesture.initialDistance = 0;

    if (viewerScale < 1.05) {
      resetViewerZoom();
    }

    return;
  }

  const now = Date.now();

  if (now - gesture.lastTap < 280) {
    if (viewerScale > 1) {
      resetViewerZoom();
    } else {
      setViewerScale(2.5);
    }

    gesture.lastTap = 0;
  } else {
    gesture.lastTap = now;
  }
};

const handleViewerDoubleClick = () => {
  if (viewerScale > 1) {
    resetViewerZoom();
  } else {
    setViewerScale(2.5);
  }
};
  return (
    <div
  className="messages"
  ref={messagesContainerRef}
>
{loading && (
  <div className="message-list-loading">
    <div className="message-loading-spinner"></div>
  </div>
)}
   <div
  className={`floating-date-pill ${
    showFloatingDate ? "show" : ""
  }`}
>
  {floatingDate}
</div>

      {messages.map((message, index) => {
  // Collect images belonging to the same upload group
  const imageGroup =
    message.mediaType === "image" && message.mediaGroupId
      ? messages.filter(
          (item) =>
            item.mediaType === "image" &&
            item.mediaGroupId === message.mediaGroupId
        )
      : [message];

  // Render the complete group only once
  const firstGroupIndex = messages.findIndex(
    (item) => item._id === imageGroup[0]?._id
  );

  if (
    imageGroup.length > 1 &&
    index !== firstGroupIndex
  ) {
    return null;
  }
  const previousMessage =
    messages[index - 1];

  const showUnreadDivider =
  unreadCount > 0 &&
  message._id ===
    firstUnreadMessageId;
  const showDateSeparator =
    !previousMessage ||
    new Date(
      previousMessage.createdAt
    ).toDateString() !==
      new Date(
        message.createdAt
      ).toDateString();


  return (
    <React.Fragment
      key={message._id}
    >
{showUnreadDivider && (
  <div
    ref={unreadDividerRef}
    className="unread-separator"
  >
    <span>
      {unreadCount} unread message
      {unreadCount > 1 ? "s" : ""}
    </span>
  </div>
)}

{showDateSeparator && (
  <div
  className="date-separator"
  data-date={getDateLabel(
    message.createdAt
  )}
>
    <span>
      {getDateLabel(
        message.createdAt
      )}
    </span>
  </div>
)}
  <div
    className={`message-row ${
      String(message.sender) ===
      String(user._id)
        ? "sent-row"
        : "received-row"

  } ${
      selectedMessages.includes(message._id)
      ? "message-row-active"
      : ""
  }`}
  onClick={() => {
  if (selectedMessages.length > 0) {
    toggleMessageSelection(
      message._id
    );
  }
}}
    onTouchStart={(e) =>
      handleTouchStart(
        e,
        message
      )
    }
    onTouchMove={(e) =>
      handleTouchMove(
        e,
        message
      )
    }
    onTouchEnd={(e) =>
      handleTouchEnd(
        e,
        message
      )
    }
    onContextMenu={(e) =>
      e.preventDefault()
    }
  >
    <div
      ref={(el) =>
        (messageRefs.current[
          message._id
        ] = el)
      }
      className={`message ${
  swipingId === message._id
    ? "swiping"
    : ""
} ${
  String(message.sender) === String(user._id)
    ? "sent"
    : "received"
} ${
  message.mediaType === "image" && message.mediaUrl
    ? "image-message-bubble"
    : ""
}`}
      style={{
        transform:
          swipingId ===
          message._id
            ? `translateX(${swipeDistance}px)`
            : "translateX(0)",
      }}
      onMouseLeave={() =>
        setSelectedMessageId(null)
      }
    >

          {/* SWIPE ARROW */}
          {swipingId === message._id && (
            <div
              className="swipe-arrow"
              style={{
                opacity: swipeDistance / 60,
              }}
            >
              ↰
            </div>
          )}

          {/* REPLY BUTTON */}
          <button
            className="reply-btn"
            onClick={() => setReplyMessage(message)}
          >
            <MdReply />
          </button>
          {/* REPLY PREVIEW */}

{message.replyTo && !message.deletedForEveryone && (
  <div
    className={`reply-preview ${
      message.replyTo?.mediaType === "image"
        ? "reply-preview-image"
        : ""
    }`}
    onClick={() =>
      scrollToMessage(message.replyTo?._id)
    }
  >
    <div className="reply-preview-content">
      <div className="reply-author">
        {String(message.replyTo?.sender) === String(user._id)
          ? "You"
          : selectedUser?.name}
      </div>

      {message.replyTo?.deletedForEveryone ? (
        <div className="reply-preview-text">
          Deleted message
        </div>
      ) : message.replyTo?.mediaType === "image" ? (
           <div className="reply-preview-media">  
      {Number(message.replyTo?.mediaGroupCount) > 1 ? (  
        <>  
          <MdImage className="reply-preview-image-icon" />  

          <span className="reply-preview-text">  
            {message.replyTo.mediaGroupCount} Photos  
          </span>  
        </>  
      ) : (  
        <>  
          <MdImage className="reply-preview-image-icon" />  

          <span className="reply-preview-text">  
            {message.replyTo?.text?.trim() || "Photo"}  
          </span>  
        </>  
      )}  
    </div>  
      ) : (
        <div className="reply-preview-text">
          {message.replyTo?.text}
        </div>
      )}
    </div>

    {message.replyTo?.mediaType === "image" &&
      Number(message.replyTo?.mediaGroupCount || 1) === 1 &&
      message.replyTo?.mediaUrl &&
      !message.replyTo?.deletedForEveryone && (
        <img
          src={message.replyTo.mediaUrl}
          alt="Replied image"
          className="reply-preview-thumbnail"
        />
      )}
  </div>
)}
{/* MESSAGE CONTENT */}
{message.deletedForEveryone ? (
  <div className="message-content deleted-message">
    <MdBlock className="deleted-icon" />
    {String(message.sender) === String(user._id)
      ? "You deleted this message"
      : "This message was deleted"}
  </div>
) : (
  <>
    {/* GROUPED IMAGE MESSAGES */}
    {message.mediaType === "image" && message.mediaUrl && (
      <div
        className={`message-image-grid ${
          imageGroup.length === 1
            ? "single-image"
            : imageGroup.length === 2
            ? "two-images"
            : imageGroup.length === 3
            ? "three-images"
            : "multiple-images"
        }`}
      >
        {imageGroup.slice(0, 4).map((image, imageIndex) => {
          const hasMoreImages =
            imageGroup.length > 4 && imageIndex === 3;

          return (
            <div
              key={image._id}
              className="message-image-tile"
              onClick={(e) => {
  e.stopPropagation();

  if (suppressImageClick.current) {
    suppressImageClick.current = false;
    return;
  }

  if (selectedMessages.length > 0) {
    toggleMessageSelection(image._id);
    return;
  }

  openImageViewer(imageGroup, image);
}}
              onTouchStart={(e) => {
                e.stopPropagation();
                handleTouchStart(e, image);
              }}
              onTouchMove={(e) => {
                e.stopPropagation();
                handleTouchMove(e, image);
              }}
              onTouchEnd={(e) => {
  e.stopPropagation();

  const deltaX =
    e.changedTouches[0].clientX -
    touchStartX.current;

  if (deltaX > 30) {
    suppressImageClick.current = true;

    setTimeout(() => {
      suppressImageClick.current = false;
    }, 400);
  }

  handleTouchEnd(e, image);
}}
              onContextMenu={(e) => e.preventDefault()}
            >
               <img
  src={image.mediaUrl}
  alt="Shared image"
  className="message-image"
  loading="lazy"
  onLoad={(e) => {
    const grid = e.currentTarget.closest(
      ".message-image-grid"
    );

    const bubble = grid?.closest(
      ".image-message-bubble"
    );

    if (grid && bubble) {
      bubble.style.width =
        `${grid.getBoundingClientRect().width}px`;
    }
  }}
/>

              {hasMoreImages && (
                <div className="image-more-overlay">
                  +{imageGroup.length - 4}
                </div>
              )}

              {isUploadingImage(image) && (
                <div className="image-upload-overlay">
                  <button
                    type="button"
                    className="image-upload-cancel"
                    onClick={(e) => {
                      e.stopPropagation();
                      cancelUpload?.(image._id);
                    }}
                    aria-label="Cancel image upload"
                  >
                    <span className="image-upload-spinner" />
                    <span className="image-upload-x">
                      <MdClose />
                    </span>
                  </button>
                </div>
              )}

              {isRetryableImage(image) && (
                <div className="image-upload-overlay">
                  <button
                    type="button"
                    className="image-upload-retry"
                    onClick={(e) => {
                      e.stopPropagation();
                      retryUpload?.(image._id);
                    }}
                    aria-label="Retry image upload"
                  >
                    Retry
                  </button>
                </div>
              )}

              {imageIndex === Math.min(imageGroup.length, 4) - 1 && (
                <span className="image-message-time">
                  {image.starredBy?.includes(user._id) && (
                    <span className="star-wrapper">
                      <MdStar className="starred-icon" />

                      {animatedStarIds?.includes(image._id) && (
                        <MdStar className="star-fly" />
                      )}
                    </span>
                  )}

                  {new Date(image.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}

                  {!image.uploadState && getStatusIcon(image)}
                </span>
              )}

              {imageIndex > 0 && (
                <button
                  type="button"
                  className="image-tile-reply"
                  onClick={(e) => {
                    e.stopPropagation();
                    setReplyMessage(image);
                  }}
                  aria-label="Reply to image"
                >
                  <MdReply />
                </button>
              )}

              {image.reactions?.length > 0 && (
                <div className="image-tile-reactions">
                  {renderReactions(image)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    )}

    {/* IMAGE CAPTION */}
    {message.mediaType === "image" && message.text?.trim() && (
      <div className="image-message-caption">
        {message.text}
      </div>
    )}

    {/* NORMAL TEXT MESSAGE */}
    {message.mediaType !== "image" && message.text && (
      <div className="message-content">
        {message.text}
      </div>
    )}
  </>
)}

          {/* REACTIONS */}
          {renderReactions(message)}

          {/* TIME */}

{!(message.mediaType === "image" && message.mediaUrl) && (
  <span className="message-time">
    {message.starredBy?.includes(user._id) && (
      <span className="star-wrapper">
        <MdStar className="starred-icon" />

        {animatedStarIds?.includes(message._id) && (
          <MdStar className="star-fly" />
        )}
      </span>
    )}

    {new Date(message.createdAt).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })}

    {getStatusIcon(message)}
  </span>

  )}

          {/* QUICK REACTION BAR */}
{selectedMessageId === message._id &&
 !message.deletedForEveryone && (
  <div className="reaction-bar">
              {QUICK_REACTIONS.map((emoji) => (
                <span
                  key={emoji}
                  onClick={() => sendReaction(message._id, emoji)}
                >
                  {emoji}
                </span>
              ))}

              <span
                className="plus-btn"
                onClick={(e) => {
    e.stopPropagation();
    setPickerTarget(message._id);
  }}
              >
                <MdAddReaction />
              </span>
            </div>
          )}

</div>
</div>
</React.Fragment>
);
})}
{/* ================= FULL-SCREEN IMAGE VIEWER ================= */}

{imageViewer && (() => {
  const currentImage =
    imageViewer.images[imageViewer.index];

  return (
    <div
      className="image-viewer-overlay"
      onClick={closeImageViewer}
    >
      {/* TOOLBAR */}

      <div
        className="image-viewer-toolbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="image-viewer-toolbar-left">
          <button
            type="button"
            className="image-viewer-action"
            onClick={closeImageViewer}
            aria-label="Close image viewer"
          >
            <MdClose />
          </button>

          <span className="image-viewer-count">
            {imageViewer.index + 1} /{" "}
            {imageViewer.images.length}
          </span>
        </div>

        <div className="image-viewer-toolbar-right">
          <a
            className="image-viewer-action"
            href={currentImage.mediaUrl}
            download
            target="_blank"
            rel="noreferrer"
            aria-label="Download image"
            onClick={(e) => e.stopPropagation()}
          >
            <MdDownload />
          </a>
        </div>
      </div>

      {/* IMAGE DISPLAY */}

      <div
        className="image-viewer-stage"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={handleViewerTouchStart}
        onTouchMove={handleViewerTouchMove}
        onTouchEnd={handleViewerTouchEnd}
      >
        <img
          key={currentImage._id}
          src={currentImage.mediaUrl}
          alt="Full-screen shared image"
          className="image-viewer-image"
          draggable={false}
          onDoubleClick={handleViewerDoubleClick}
          style={{
            transform: `translate(${viewerPosition.x}px, ${viewerPosition.y}px) scale(${viewerScale})`,
          }}
        />

        {imageViewer.images.length > 1 && (
          <>
            <button
              type="button"
              className="image-viewer-nav image-viewer-prev"
              onClick={(e) => {
                e.stopPropagation();
                navigateViewer(-1);
              }}
              aria-label="Previous image"
            >
              <MdChevronLeft />
            </button>

            <button
              type="button"
              className="image-viewer-nav image-viewer-next"
              onClick={(e) => {
                e.stopPropagation();
                navigateViewer(1);
              }}
              aria-label="Next image"
            >
              <MdChevronRight />
            </button>
          </>
        )}
      </div>
    </div>
  );
})()}
{pickerTarget && (
  <>
    <div
      className="emoji-picker-backdrop"
      onClick={() => {
        setPickerTarget(null);
        setSelectedMessageId(null);
      }}
    />

    <div
      className="emoji-picker-wrapper"
      onClick={(e) =>
        e.stopPropagation()
      }
    >
      <EmojiPicker theme="dark"
        autoFocusSearch={false}
        height={320}
        width="100%"
        lazyLoadEmojis
        onEmojiClick={(data) =>
          sendReaction(
            pickerTarget,
            data.emoji
          )
        }
      />
    </div>
  </>
)}
  {showScrollButton && (
  <button
    className="scroll-bottom-btn"
    onClick={jumpToBottom}
  >
    <MdKeyboardDoubleArrowDown />
  </button>
)}
<div ref={messagesEndRef} />
</div>
);
}
