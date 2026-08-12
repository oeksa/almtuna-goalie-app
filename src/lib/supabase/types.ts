export type UserRole = "coach" | "goalie";
export type UploadStatus = "pending" | "uploading" | "done" | "failed";
export type CommentVisibility = "private" | "shared";
export type FocusStatus = "active" | "done";
export type LinkRequestStatus = "pending" | "approved" | "rejected";

export type AppUser = {
  id: string;
  auth_id: string;
  role: UserRole;
  name: string;
  email: string;
  created_at: string;
};

export type Goalie = {
  id: string;
  user_id: string;
  coach_id: string | null;
  created_at: string;
};

export type TrainingSession = {
  id: string;
  goalie_id: string;
  date: string;
  title: string | null;
  created_at: string;
};

export type Video = {
  id: string;
  training_session_id: string;
  uploaded_by: string;
  r2_key: string;
  upload_status: UploadStatus;
  shared: boolean;
  shared_at: string | null;
  created_at: string;
};

export type TagType = {
  id: string;
  coach_id: string;
  key: string;
  label: string;
  is_default: boolean;
  created_at: string;
};

export type Tag = {
  id: string;
  video_id: string;
  timestamp_seconds: number;
  tag_type: string;
  created_by: string;
  created_at: string;
};

export type Comment = {
  id: string;
  video_id: string | null;
  training_session_id: string | null;
  timestamp_seconds: number | null;
  text: string;
  visibility: CommentVisibility;
  created_by: string;
  created_at: string;
};

export type FocusArea = {
  id: string;
  goalie_id: string;
  text: string;
  status: FocusStatus;
  created_at: string;
};

export type Bookmark = {
  id: string;
  video_id: string;
  timestamp_seconds: number;
  created_by: string;
  created_at: string;
};

export type Drawing = {
  id: string;
  video_id: string;
  timestamp_seconds: number;
  layer_data: unknown;
  created_by: string;
  created_at: string;
};

export type InviteCode = {
  id: string;
  code: string;
  coach_id: string;
  used_by: string | null;
  created_at: string;
  used_at: string | null;
};

export type LinkRequest = {
  id: string;
  goalie_user_id: string;
  coach_id: string;
  status: LinkRequestStatus;
  created_at: string;
  resolved_at: string | null;
};
