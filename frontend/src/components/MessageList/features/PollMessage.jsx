
import React, { useEffect, useRef, useState } from "react";
import { MdBarChart, MdCheck } from "react-icons/md";
import API from "../../../utils/axios";
import "./PollMessage.css";

export default function PollMessage({
  message,
  currentUserId,
  currentUser,
  selectionMode = false,
  readOnly = false,
  onPollUpdated,
  onOpenPollDetails,
}) {
  const [poll, setPoll] = useState(message?.poll || null);
  const [error, setError] = useState("");

  // Keep the latest poll synchronously, even before React rerenders.
  const pollRef = useRef(message?.poll || null);

  // Requests for this poll are processed in click order.
  const queueRef = useRef(Promise.resolve());

  const pendingCountRef = useRef(0);
  const latestSequenceRef = useRef(0);
  const lastSuccessfulSequenceRef = useRef(0);

  // Last authoritative message received from the server.
  const lastServerMessageRef = useRef(message);

  useEffect(() => {
    // Ignore incoming socket/parent updates while local votes are pending.
    if (pendingCountRef.current === 0) {
      const incomingPoll = message?.poll || null;

      pollRef.current = incomingPoll;
      setPoll(incomingPoll);

      lastServerMessageRef.current = message;
    }
  }, [message]);

  if (!poll) return null;

  const getId = (value) => {
    if (!value) return "";
    return String(value._id || value);
  };

  const votes = poll.votes || [];
  const options = poll.options || [];

  const myVote = votes.find(
    (vote) => getId(vote.user) === String(currentUserId)
  );

  const myOptionIds = (myVote?.optionIds || []).map(getId);

  const totalVoters = votes.length;

  const isExpired =
    poll.endsAt &&
    new Date(poll.endsAt).getTime() <= Date.now();

  const getOptionVoteCount = (optionId) =>
    votes.filter((vote) =>
      (vote.optionIds || []).some(
        (id) => getId(id) === getId(optionId)
      )
    ).length;

const getRecentVoters = (optionId) => {
  if (poll.hideVoterNames) return [];

  return votes
    .filter((vote) =>
      (vote.optionIds || []).some(
        (id) => getId(id) === getId(optionId)
      )
    )
    .filter(
      (vote) =>
        vote.user && typeof vote.user === "object"
    )
    .slice(0, 2)
    .map((vote) => vote.user);
};

  const createOptimisticPoll = (basePoll, optionId) => {
    const updatedVotes = (basePoll.votes || []).map((vote) => ({
      ...vote,
      optionIds: [...(vote.optionIds || [])],
      optionVotedAt: [...(vote.optionVotedAt || [])],
    }));

    const existingIndex = updatedVotes.findIndex(
      (vote) => getId(vote.user) === String(currentUserId)
    );

    let userVote =
      existingIndex >= 0
        ? updatedVotes[existingIndex]
        : null;

    if (!userVote) {
      userVote = {
        user: currentUser || currentUserId,
        optionIds: [],
        optionVotedAt: [],
      };

      updatedVotes.push(userVote);
    }

    const alreadySelected = userVote.optionIds.some(
      (id) => getId(id) === String(optionId)
    );

    if (!basePoll.allowMultipleAnswers) {
      if (alreadySelected) {
        const index = updatedVotes.findIndex(
          (vote) => getId(vote.user) === String(currentUserId)
        );

        if (index !== -1) {
          updatedVotes.splice(index, 1);
        }
      } else {
        userVote.optionIds = [optionId];

        userVote.optionVotedAt = [
          {
            optionId,
            votedAt: new Date().toISOString(),
          },
        ];
      }
    } else if (alreadySelected) {
      userVote.optionIds = userVote.optionIds.filter(
        (id) => getId(id) !== String(optionId)
      );

      userVote.optionVotedAt = userVote.optionVotedAt.filter(
        (item) => getId(item.optionId) !== String(optionId)
      );

      if (userVote.optionIds.length === 0) {
        const index = updatedVotes.findIndex(
          (vote) => getId(vote.user) === String(currentUserId)
        );

        if (index !== -1) {
          updatedVotes.splice(index, 1);
        }
      }
    } else {
      userVote.optionIds.push(optionId);

      userVote.optionVotedAt.push({
        optionId,
        votedAt: new Date().toISOString(),
      });
    }

    return {
      ...basePoll,
      votes: updatedVotes,
    };
  };

  const voteForOption = (optionId) => {
    if (
      selectionMode ||
      isExpired ||
      !currentUserId
    ) {
      return;
    }

    // Use the ref so rapid clicks never use stale React state.
    const basePoll = pollRef.current;

    if (!basePoll) return;

    const optimisticPoll = createOptimisticPoll(
      basePoll,
      optionId
    );

    // Immediately update both the ref and the UI.
    pollRef.current = optimisticPoll;
    setPoll(optimisticPoll);
    setError("");

    const sequence = ++latestSequenceRef.current;

    pendingCountRef.current += 1;

    const request = queueRef.current
      .catch(() => {})
      .then(async () => {
        try {
          const { data } = await API.post(
            `/messages/poll/${message._id}/vote`,
            {
              userId: currentUserId,
              optionId,
            }
          );

          lastServerMessageRef.current = data;
          lastSuccessfulSequenceRef.current = sequence;

          // Only the newest request may replace optimistic state.
          if (sequence === latestSequenceRef.current) {
            pollRef.current = data.poll;
            setPoll(data.poll);
            onPollUpdated?.(data);
          }
        } catch (err) {
          if (sequence === latestSequenceRef.current) {
            setError(
              err.response?.data?.message ||
                "Couldn't submit your vote. Please try again."
            );
          }
        } finally {
          pendingCountRef.current -= 1;

          // Once the queue is empty, reconcile with the server.
          if (pendingCountRef.current === 0) {
            if (
              lastSuccessfulSequenceRef.current <
              latestSequenceRef.current
            ) {
              const serverMessage =
                lastServerMessageRef.current;

              const serverPoll = serverMessage?.poll || null;

              pollRef.current = serverPoll;
              setPoll(serverPoll);

              if (serverMessage) {
                onPollUpdated?.(serverMessage);
              }
            }
          }
        }
      });

    queueRef.current = request.catch(() => {});
  };

  const formatDeadline = (date) => {
    if (!date) return "";

    return new Date(date).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  return (
    <div
  className="poll-message"
  onClick={(event) => {
    if (!readOnly && !selectionMode) {
      event.stopPropagation();
    }
  }}
>
      <div className="poll-message-question">
        <MdBarChart />
        <span>{poll.question}</span>
      </div>

      {poll.allowMultipleAnswers && (
        <div className="poll-message-hint">
          Select one or more options
        </div>
      )}


<div className="poll-message-options">
  {options.map((option) => {
    const optionId = getId(option._id);
    const count = getOptionVoteCount(optionId);

    const percentage =
      totalVoters > 0
        ? Math.round((count / totalVoters) * 100)
        : 0;

    const selected = myOptionIds.includes(optionId);
    const recentVoters = getRecentVoters(optionId);

    return (
      <div
        key={optionId}
        className="poll-message-option"
        role="button"
        tabIndex={
  readOnly || selectionMode || isExpired ? -1 : 0
}
aria-disabled={readOnly || selectionMode || isExpired}
        onClick={(event) => {
  if (readOnly || selectionMode) return;

  event.stopPropagation();
  voteForOption(optionId);
}}
        onKeyDown={(event) => {
  if (
    !readOnly &&
    !selectionMode &&
    !isExpired &&
    (event.key === "Enter" || event.key === " ")
  ) {
    event.preventDefault();
    event.stopPropagation();
    voteForOption(optionId);
  }
}}
      >
        {/* Top row: indicator, option text, voters and count */}
        <div className="poll-option-content">
          <span className={`poll-option-indicator ${
            selected ? "poll-indicator-selected" : ""
          }`}>
            {selected && <MdCheck />}
          </span>

          <span className="poll-option-text">
            {option.text}
          </span>

          <div className="poll-option-results">
            {!poll.hideVoterNames &&
              recentVoters.length > 0 && (
                <div className="poll-option-avatars">
                  {recentVoters.map((voter) =>
                    voter.avatar ? (
                      <img
                        key={getId(voter._id)}
                        src={voter.avatar}
                        alt={voter.name || "Voter"}
                        className="poll-option-avatar"
                        title={voter.name || "Voter"}
                      />
                    ) : null
                  )}
                </div>
              )}

            <span className="poll-option-count">
              {count}
            </span>
          </div>
        </div>

        {/* Slim progress bar: starts below option text */}
        <div className="poll-option-progress">
          <div
            className="poll-option-progress-fill"
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>
    );
  })}
</div>


      <div className="poll-message-footer">
        {poll.hideVoterNames && (
          <span className="poll-private-label">
            Voter names hidden
          </span>
        )}

        {poll.endsAt && (
          <span>
            {isExpired
              ? "Voting ended"
              : `Ends ${formatDeadline(poll.endsAt)}`}
          </span>
        )}
      </div>
      
      {error && (
        <div className="poll-message-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

