import { useNavigate } from "react-router-dom";
import React, {
  useState,
  useEffect,
  useContext,
  useCallback,
} from "react";
import ChatHeader from "./ChatHeader";
import MessageList from "./MessageList/MessageList";
import MessageInput from "./MessageInput";
import PollComposer from "./MessageList/features/PollComposer";
import PollDetails from "./MessageList/features/PollDetails";
import socket from "../utils/socket";
import { AuthContext } from "../context/AuthContext";
import API from "../utils/axios";
import "./ChatWindow.css";

export default function ChatWindow({
  selectedUser,
  setSelectedUser,
  typingUser,
  onlineUsers,
  jumpToMessageId,
}) {
 
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [selectedMessages, setSelectedMessages] =
  useState([]);
  const [messages, setMessages] = useState([]);
  const [replyMessage, setReplyMessage] = useState(null);
  // Image upload controls shared with MessageList
const [uploadHandlers, setUploadHandlers] = useState(null);

const handleRegisterUploadHandlers = useCallback((handlers) => {
  setUploadHandlers(handlers);
}, []);
  const [showDeletePopup, setShowDeletePopup] =
  useState(false);
  const [animatedStarIds, setAnimatedStarIds] =
  useState([]);
  const selectedMessageObjects =
  messages.filter((m) =>
    selectedMessages.includes(m._id)
  );
 const [showPollComposer, setShowPollComposer] = useState(false);
 const [selectedPollMessageId, setSelectedPollMessageId] =
  useState(null);

const [pollDetailsContacts, setPollDetailsContacts] =
  useState([]);
const selectedPollMessage = messages.find(
  (message) =>
    message._id === selectedPollMessageId
);
  const starIconFilled =
  selectedMessageObjects.length > 0 &&
  selectedMessageObjects.every((message) =>
    message.starredBy?.some(
      (id) => String(id) === String(user._id)
    )
  );
  const containsPoll = selectedMessageObjects.some(
  (message) => message.mediaType === "poll"
);
  const openForwardScreen = () => {
  if (selectedMessages.length === 0 || containsPoll) return;

  navigate("/forward", {
    state: {
      messageIds: selectedMessages,
    },
  });
};

const canDeleteForEveryone =
  selectedMessageObjects.length > 0 &&
  selectedMessageObjects.every((m) => {
    const isMine =
      String(m.sender) ===
      String(user._id);

    const withinWindow =
      Date.now() -
        new Date(
          m.createdAt
        ).getTime() <
      48 * 60 * 60 * 1000;

    return (
      isMine &&
      withinWindow &&
      !m.deletedForEveryone
    );
  });

const handleOpenPollDetails = (message, contacts) => {
  setSelectedPollMessageId(message._id);
  setPollDetailsContacts(contacts || []);
};

const handleClosePollDetails = () => {
  setSelectedPollMessageId(null);
  setPollDetailsContacts([]);
};

  /* ================= MESSAGE SYNC (LOCAL + OPTIMISTIC) ================= */

// Add an image immediately while it is uploading
const handleOptimisticMessage = useCallback((message) => {
  setMessages((prev) => {
    const exists = prev.some((m) => m._id === message._id);
    return exists ? prev : [...prev, message];
  });
}, []);

// Replace an optimistic message with the actual server message
const handleNewMessage = useCallback((message, optimisticId = null) => {
  setMessages((prev) => {
    const index = prev.findIndex(
      (m) =>
        m._id === optimisticId ||
        m._id === message._id
    );

    if (index === -1) {
      return [...prev, message];
    }

    return prev.map((m, i) =>
      i === index ? message : m
    );
  });
}, []);

// Update upload status: uploading, failed, etc.
const handleUpdateMessage = useCallback((messageId, updates) => {
  setMessages((prev) =>
    prev.map((m) =>
      m._id === messageId
        ? { ...m, ...updates }
        : m
    )
  );
}, []);

// Remove a cancelled optimistic image
const handleRemoveMessage = useCallback((messageId) => {
  setMessages((prev) =>
    prev.filter((m) => m._id !== messageId)
  );
}, []);

  /*DELETE FOR ME */
  const handleDeleteForMe =
  async () => {
    try {
      await Promise.all(
        selectedMessages.map((id) =>
          API.post(
            `/messages/delete-for-me/${id}`,
            {
              userId: user._id,
            }
          )
        )
      );

      setMessages((prev) =>
        prev.filter(
          (m) =>
            !selectedMessages.includes(
              m._id
            )
        )
      );

      setSelectedMessages([]);
      setShowDeletePopup(false);
    } catch (error) {
      console.error(error);
    }
  };

  /*DELETE FOR EVERYONE */
  const handleDeleteForEveryone =
  async () => {
    try {
      const responses =
        await Promise.all(
          selectedMessages.map((id) =>
            API.post(
              `/messages/delete-for-everyone/${id}`,
              {
                userId: user._id,
              }
            )
          )
        );

      const updatedMessages =
        responses.map(
          (r) => r.data
        );

      setMessages((prev) =>
        prev.map((m) => {
          const updated =
            updatedMessages.find(
              (u) =>
                u._id === m._id
            );

          return updated || m;
        })
      );

      setSelectedMessages([]);
      setShowDeletePopup(false);
    } catch (error) {
      console.error(error);
    }
  };

/* ================= STAR ================= */

const handleToggleStar = async () => {
  const ids = [...selectedMessages];

  // Exit selection mode immediately
  setSelectedMessages([]);

  try {
    const responses = await Promise.all(
      ids.map((id) =>
        API.post(`/messages/star/${id}`, {
          userId: user._id,
        })
      )
    );

    const updatedMessages = responses.map(
      (r) => r.data
    );

    setMessages((prev) =>
      prev.map((msg) => {
        const updated = updatedMessages.find(
          (m) => m._id === msg._id
        );

        return updated || msg;
      })
    );
   // Animate only newly starred messages
const newlyStarred = updatedMessages
  .filter((msg) =>
    msg.starredBy?.includes(user._id)
  )
  .map((msg) => msg._id);

setAnimatedStarIds(newlyStarred);

setTimeout(() => {
  setAnimatedStarIds([]);
}, 3000);
  } catch (error) {
    console.error(error);
  }
};
  /* ================= SOCKET: GLOBAL MESSAGE SYNC ================= */

  useEffect(() => {
    if (!user?._id) return;

    const handleReceiveMessage = (message) => {
      const senderId = String(message.sender);
      const receiverId = String(message.receiver);

      const selectedId = String(selectedUser?._id);

      // only inject messages relevant to current chat
      if (
        selectedId &&
        (senderId === selectedId || receiverId === selectedId)
      ) {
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

    const handleReactionUpdate = (message) => {
      const selectedId = String(selectedUser?._id);

      if (!selectedId) return;

      if (
        String(message.sender) === selectedId ||
        String(message.receiver) === selectedId
      ) {
        setMessages((prev) =>
          prev.map((m) =>
            m._id === message._id ? message : m
          )
        );
      }
    };

    socket.on("receiveMessage", handleReceiveMessage);
    socket.on("messageStatusUpdated", handleReceiveMessage);

    // NEW: reactions support
    socket.on("messageReactionUpdated", handleReactionUpdate);

    return () => {
      socket.off("receiveMessage", handleReceiveMessage);
      socket.off("messageStatusUpdated", handleReceiveMessage);
      socket.off("messageReactionUpdated", handleReactionUpdate);
    };
  }, [selectedUser, user]);

  /* ================= RESET CHAT ON USER CHANGE ================= */

  useEffect(() => {
    setMessages([]);
    setReplyMessage(null);
  }, [selectedUser?._id]);
 
  return (
    <div className="chat-window">
      {!selectedUser ? (
        <div className="welcome-screen">
          <h1>WhatsApp MERN</h1>

          <p>Select a chat to start messaging</p>
        </div>
      ) : (
        <>
          <ChatHeader
            user={user}
            selectedUser={selectedUser}
            setSelectedUser={setSelectedUser}
            typing={typingUser === selectedUser?._id}
            onlineUsers={onlineUsers}
            lastSeen={selectedUser?.lastSeen}
            selectedMessages={selectedMessages}
            setSelectedMessages={setSelectedMessages}
            setShowDeletePopup={setShowDeletePopup}
            openForwardScreen={openForwardScreen}
            handleToggleStar={handleToggleStar}
            starIconFilled={starIconFilled}
            isContact={selectedUser?.isContact === true}
            disableForward={containsPoll}
          />

          <MessageList
            selectedUser={selectedUser}
            messages={messages}
            setMessages={setMessages}
            setReplyMessage={setReplyMessage}
            selectedMessages={selectedMessages}
            setSelectedMessages={setSelectedMessages}
            animatedStarIds={animatedStarIds}
            jumpToMessageId={jumpToMessageId}
            retryUpload={uploadHandlers?.retry}
            cancelUpload={uploadHandlers?.cancel}
            onOpenPollDetails={handleOpenPollDetails}
          />

          <MessageInput
  selectedUser={selectedUser}
  onMessageSent={handleNewMessage}
  onOptimisticMessage={handleOptimisticMessage}
  onUpdateMessage={handleUpdateMessage}
  onRemoveMessage={handleRemoveMessage}
  onRegisterUploadHandlers={handleRegisterUploadHandlers}
  replyMessage={replyMessage}
  setReplyMessage={setReplyMessage}
  onOpenPollComposer={() => setShowPollComposer(true)}
/>

{showPollComposer && (
  <PollComposer
    selectedUser={selectedUser}
    onMessageSent={handleNewMessage}
    onClose={() => setShowPollComposer(false)}
  />
)}
{selectedPollMessage && (
  <PollDetails
    message={selectedPollMessage}
    contacts={pollDetailsContacts}
    currentUser={user}
    onClose={handleClosePollDetails}
  />
)}
          {showDeletePopup && (
  <>
    <div
      className="emoji-picker-backdrop"
      onClick={() => {
  setShowDeletePopup(false);
  setSelectedMessages([]);
}}
    />

    <div className="delete-popup">
      <h4>
        Delete
        {" "}
        {selectedMessages.length}
        {" "}
        message(s)?
      </h4>

      <div
  className={`popup-actions ${
    canDeleteForEveryone
      ? "three-actions"
      : "two-actions"
  }`}
>
  {canDeleteForEveryone ? (
    <>
      <button
        className="popup-btn delete-all-btn"
        onClick={handleDeleteForEveryone}
      >
        Delete for everyone
      </button>

      <button
        className="popup-btn delete-me-btn"
        onClick={handleDeleteForMe}
      >
        Delete for me
      </button>

      <button
        className="popup-btn cancel-btn"
        onClick={() => {
          setShowDeletePopup(false);
          setSelectedMessages([]);
        }}
      >
        Cancel
      </button>
    </>
  ) : (
    <>
      <button
        className="popup-btn cancel-btn"
        onClick={() => {
          setShowDeletePopup(false);
          setSelectedMessages([]);
        }}
      >
        Cancel
      </button>

      <button
        className="popup-btn delete-me-btn"
        onClick={handleDeleteForMe}
      >
        Delete for me
      </button>
    </>
  )}
</div>
    </div>
  </>
)}
        </>
      )}
    </div>
  );
}
