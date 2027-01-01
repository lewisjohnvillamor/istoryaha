#!/usr/bin/env bash
# Puts Istoryaha on Google Cloud Run, with recordings in a private bucket.
# Safe to run again: it then only updates the app.
#
#   gcloud auth login
#   ./scripts/deploy.sh YOUR_PROJECT_ID [REGION]
set -euo pipefail

project=${1:?Usage: ./scripts/deploy.sh PROJECT_ID [REGION]}
region=${2:-asia-southeast1}
name=istoryaha
bucket="$project-$name"
secret="$name-gemini"
account="$name-app@$project.iam.gserviceaccount.com"
g() { gcloud --project "$project" --quiet "$@"; }

cd "$(dirname "$0")/.."
echo "Turning on the services that are needed"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com storage.googleapis.com

if ! g iam service-accounts describe "$account" >/dev/null 2>&1; then
  g iam service-accounts create "$name-app" --display-name "Istoryaha app"
  sleep 10 # new accounts take a moment to exist everywhere
fi

if ! g storage buckets describe "gs://$bucket" >/dev/null 2>&1; then
  g storage buckets create "gs://$bucket" --location "$region" --uniform-bucket-level-access --public-access-prevention
fi
g storage buckets add-iam-policy-binding "gs://$bucket" --member "serviceAccount:$account" --role roles/storage.objectUser >/dev/null

if ! g secrets describe "$secret" >/dev/null 2>&1; then
  read -rsp "Gemini API key (hidden while you paste): " key; echo
  printf %s "$key" | g secrets create "$secret" --replication-policy automatic --data-file -
fi
g secrets add-iam-policy-binding "$secret" --member "serviceAccount:$account" --role roles/secretmanager.secretAccessor >/dev/null

# One instance only: changes are kept in order in memory. See server/store.ts.
g run deploy "$name" --source . --region "$region" --service-account "$account" \
  --allow-unauthenticated --min-instances 0 --max-instances 1 --concurrency 80 --memory 1Gi --timeout 120 \
  --execution-environment gen2 \
  --set-secrets "GEMINI_API_KEY=$secret:latest" \
  --set-env-vars "DATA_DIR=/data,GEMINI_MODEL=${GEMINI_MODEL:-gemini-3.8-flash}" \
  --clear-volume-mounts --clear-volumes \
  --add-volume "name=data,type=cloud-storage,bucket=$bucket" \
  --add-volume-mount "volume=data,mount-path=/data"

g run services describe "$name" --region "$region" --format 'value(status.url)'
