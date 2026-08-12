-- Fix: videos_update och comments_update tillät ägaren att peka om en rad
-- (training_session_id / video_id) till ett mål utanför sin egen räckvidd,
-- eftersom with check bara validerade uploaded_by/created_by och inte det
-- NYA målets ägarskap. Detta stänger den luckan.

drop policy videos_update on videos;
create policy videos_update on videos for update
  using (
    uploaded_by = app_user_id()
    or exists (
      select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
      where ts.id = videos.training_session_id and g.coach_id = app_user_id()
    )
  )
  with check (
    (
      uploaded_by = app_user_id()
      and exists (
        select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
        where ts.id = videos.training_session_id
          and (g.coach_id = app_user_id() or g.user_id = app_user_id())
      )
    )
    or exists (
      select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
      where ts.id = videos.training_session_id and g.coach_id = app_user_id()
    )
  );

drop policy comments_update on comments;
create policy comments_update on comments for update
  using (
    created_by = app_user_id()
    or exists (
      select 1 from goalies g
      left join training_sessions ts on ts.id = comments.training_session_id
      left join videos v on v.id = comments.video_id
      left join training_sessions ts2 on ts2.id = v.training_session_id
      where g.coach_id = app_user_id()
        and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
    )
  )
  with check (
    (
      created_by = app_user_id()
      and exists (
        select 1 from goalies g
        left join training_sessions ts on ts.id = comments.training_session_id
        left join videos v on v.id = comments.video_id
        left join training_sessions ts2 on ts2.id = v.training_session_id
        where (g.coach_id = app_user_id() or g.user_id = app_user_id())
          and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
      )
    )
    or exists (
      select 1 from goalies g
      left join training_sessions ts on ts.id = comments.training_session_id
      left join videos v on v.id = comments.video_id
      left join training_sessions ts2 on ts2.id = v.training_session_id
      where g.coach_id = app_user_id()
        and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
    )
  );
