"use client";

import { useSession } from "next-auth/react";
import type { ChangeEvent, FormEvent } from "react";
import { useState } from "react";
import { toast } from "react-toastify";
import { Button, Textfield } from "xtreme-ui";

import { useOrder } from "#components/context/useContext";
import NoContent from "#components/layout/NoContent";

import "./customerTabs.scss";

export interface CustomerReview {
	_id: string;
	comment: string;
	createdAt?: string;
	customer?: { fname: string; lname: string };
	rating: number;
}

export default function ReviewsTab({ restaurant, reviews, loading, onReviewSaved }: ReviewsTabProps) {
	const session = useSession();
	const { setLoginOpen } = useOrder();
	const canReview = session.status === "authenticated" && session.data?.role === "customer";
	const [rating, setRating] = useState(5);
	const [comment, setComment] = useState("");
	const [saving, setSaving] = useState(false);
	const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
	const handleCommentChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setComment(event.target.value);
	const onRatingChange = (event: ChangeEvent<HTMLInputElement>) => setRating(Number(event.target.value));

	const submitReview = async (event: FormEvent) => {
		event.preventDefault();
		setSaving(true);
		try {
			const response = await fetch(`/api/${restaurant}/reviews`, {
				body: JSON.stringify({ comment, rating }),
				headers: { "Content-Type": "application/json" },
				method: "POST",
			});
			const payload = (await response.json().catch(() => null)) as { message?: string } | null;
			if (!response.ok) {
				toast.error(payload?.message || "Unable to post review");
				return;
			}
			toast.success("Review posted");
			setComment("");
			setRating(5);
			await onReviewSaved();
		} finally {
			setSaving(false);
		}
	};

	return (
		<section className="customerTab reviewsTab">
			<div className="customerTabHeader">
				<p className="eyebrow">Guest voices</p>
				<h1>Reviews</h1>
			</div>
			{canReview && (
				<form className="reviewForm" onSubmit={submitReview}>
					<div>
						<p className="eyebrow">Your turn</p>
						<h2>Share your experience</h2>
					</div>
					<div className="reviewFormFields">
						<fieldset className="ratingField">
							<legend className="ratingLabel">Your rating</legend>
							<div className="starRating">
								{[1, 2, 3, 4, 5].map((value) => (
									<label className={value <= rating ? "active" : ""} key={value}>
										<input
											aria-label={`${value} star${value === 1 ? "" : "s"}`}
											checked={rating === value}
											name="rating"
											onChange={onRatingChange}
											type="radio"
											value={value}
										/>
										<span aria-hidden="true">★</span>
									</label>
								))}
							</div>
						</fieldset>
						<Textfield className="reviewField" onChange={handleCommentChange} placeholder="Write a review" required textarea value={comment} />
						<Button disabled={saving} label="Post review" loading={saving} type="submit" />
					</div>
				</form>
			)}
			{!canReview && session.status !== "loading" && (
				<div className="reviewForm">
					<div>
						<p className="eyebrow">Your turn</p>
						<h2>Share your experience</h2>
					</div>
					<Button label="Sign in to review" onClick={() => setLoginOpen(true)} />
				</div>
			)}
			<div className="reviewSummary">
				<strong>{average ? average.toFixed(1) : "—"}</strong>
				<div>
					<span className="stars" title={`${average.toFixed(1)} out of 5 stars`}>
						{"★".repeat(Math.round(average))}
					</span>
					<p>
						{reviews.length} {reviews.length === 1 ? "review" : "reviews"}
					</p>
				</div>
			</div>
			{loading && <div className="reviewLoading">Loading reviews...</div>}
			{!loading && !reviews.length && <NoContent animationName="GhostNoContent" label="No reviews yet" />}
			{!loading && reviews.length > 0 && (
				<div className="reviewList">
					{reviews.map((review) => {
						const name = `${review.customer?.fname ?? ""} ${review.customer?.lname ?? ""}`.trim() || "Guest";
						return (
							<article className="reviewCard" key={review._id}>
								<div className="reviewAvatar">{name.slice(0, 1).toUpperCase()}</div>
								<div className="reviewContent">
									<div className="reviewMeta">
										<div>
											<strong>{name}</strong>
											<span className="stars" title={`${review.rating} out of 5 stars`}>
												{"★".repeat(review.rating)}
											</span>
										</div>
										<time dateTime={review.createdAt}>{review.createdAt ? new Date(review.createdAt).toLocaleDateString() : ""}</time>
									</div>
									<p>{review.comment}</p>
								</div>
							</article>
						);
					})}
				</div>
			)}
		</section>
	);
}

interface ReviewsTabProps {
	loading: boolean;
	onReviewSaved: () => Promise<void>;
	restaurant: string;
	reviews: CustomerReview[];
}
