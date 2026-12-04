#!/bin/bash

read -p "Introduce el mensaje del commit: " mensaje
git add .
git commit -m "$mensaje"
git push