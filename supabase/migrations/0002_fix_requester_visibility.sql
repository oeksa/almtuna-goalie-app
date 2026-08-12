-- Fix: en tränare kunde inte se namn/e-post på den som skickat en
-- kopplingsbegäran innan den godkänts (goalies.coach_id är null tills dess).
create policy users_select_requester_by_coach on users for select
  using (
    role = 'goalie'
    and exists (
      select 1 from link_requests lr
      where lr.goalie_user_id = users.id
        and lr.coach_id = app_user_id()
        and lr.status = 'pending'
    )
  );
